#!/usr/bin/env node

/**
 * Merge FAA NASR (28-day subscription) airport data into airports.sqlite.
 * Run after import-csv.cjs. NASR covers US airports, so other countries keep
 * the OurAirports-derived values.
 *
 * Usage: node scripts/import-nasr.cjs [database-path]
 */

const fs = require("fs");
const path = require("path");
const Database = require("better-sqlite3");

const DEFAULT_DB_PATH = path.join(__dirname, "..", "dist", "airports.sqlite");
const NASR_DIR = path.join(__dirname, "..", "data", "nasr");

function parseLine(line) {
  const result = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }
  result.push(current.trim());
  return result;
}

function readCsv(file) {
  const text = fs.readFileSync(path.join(NASR_DIR, file), "utf8");
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  const headers = parseLine(lines[0].replace(/^\uFEFF/, ""));
  return lines.slice(1).map((line) => {
    const cells = parseLine(line);
    const row = {};
    headers.forEach((h, i) => {
      row[h] = cells[i] ?? "";
    });
    return row;
  });
}

const num = (v) => {
  if (v === "" || v === null || v === undefined) return null;
  const n = parseFloat(v);
  return Number.isNaN(n) ? null : n;
};

// NASR surface codes can be combined (e.g. "ASPH-CONC"); use the first part.
function nasrSurface(code) {
  const first = code.toUpperCase().split("-")[0];
  const map = {
    ASPH: "asphalt",
    CONC: "concrete",
    TURF: "grass",
    GRASS: "grass",
    DIRT: "dirt",
    GRVL: "gravel",
    GRAVEL: "gravel",
    WATER: "water",
    MATS: "metal",
    ALUMINUM: "metal",
  };
  return map[first] || null;
}

// Closed beats military beats private beats operational.
function nasrStatus(b) {
  if (b.ARPT_STATUS === "CI" || b.ARPT_STATUS === "CP") return "closed";
  const militaryOwner = ["MA", "MN", "MR"].includes(b.OWNERSHIP_TYPE_CODE);
  if (militaryOwner && b.FACILITY_USE_CODE !== "PU") return "military";
  if (b.FACILITY_USE_CODE === "PR") return "private";
  return "operational";
}

function main() {
  const dbPath = process.argv[2] || DEFAULT_DB_PATH;
  if (!fs.existsSync(dbPath)) {
    console.error("Error: Database file not found:", dbPath);
    process.exit(1);
  }

  const db = new Database(dbPath);
  db.pragma("foreign_keys = ON");

  const airports = db
    .prepare("SELECT id, icao, local, state, country_code FROM airports")
    .all();
  const byIcao = new Map(airports.map((a) => [a.icao, a.id]));
  const byLocalState = new Map();
  const byLocal = new Map();
  for (const a of airports) {
    if (!a.local) continue;
    byLocalState.set(`${a.local}|${a.state}`, a.id);
    byLocal.set(a.local, byLocal.has(a.local) ? -1 : a.id);
  }

  // NASR ARPT_ID is the FAA/local identifier; ICAO_ID is set for some airports.
  function findAirport(b) {
    if (b.ICAO_ID && byIcao.has(b.ICAO_ID)) return byIcao.get(b.ICAO_ID);
    const state = b.COUNTRY_CODE === "US" ? `US-${b.STATE_CODE}` : null;
    if (state && byLocalState.has(`${b.ARPT_ID}|${state}`)) {
      return byLocalState.get(`${b.ARPT_ID}|${state}`);
    }
    const loc = byLocal.get(b.ARPT_ID);
    if (loc && loc > 0) return loc;
    return byIcao.get(`K${b.ARPT_ID}`) || null;
  }

  const stats = {
    matched: 0,
    unmatched: 0,
    fuel: 0,
    runwaySurfaces: 0,
    endsFilled: 0,
  };
  const nasrIdToAirport = new Map(); // "STATE|ARPT_ID" -> airport id

  const updateAirport = db.prepare(`
    UPDATE airports SET
      status = CASE WHEN status = 'closed' THEN 'closed' ELSE ? END,
      is_public_use = CASE WHEN status = 'closed' THEN 0 ELSE ? END,
      has_tower = MAX(has_tower, ?),
      county = COALESCE(?, county),
      magnetic_variation = COALESCE(?, magnetic_variation),
      elevation_ft = COALESCE(elevation_ft, ?),
      updated_at = CURRENT_TIMESTAMP
    WHERE id = ?`);
  const insertFuel = db.prepare(
    "INSERT OR IGNORE INTO fuel_available (airport_id, fuel_type) VALUES (?, ?)"
  );
  const upsertInfra = db.prepare(`
    INSERT INTO infrastructure (airport_id, has_fbo, has_hangars, has_tie_downs)
    VALUES (?, NULL, ?, ?)
    ON CONFLICT(airport_id) DO UPDATE SET
      has_hangars = excluded.has_hangars, has_tie_downs = excluded.has_tie_downs`);
  const upsertOperational = db.prepare(`
    INSERT INTO operational (airport_id, airac_cycle) VALUES (?, ?)
    ON CONFLICT(airport_id) DO UPDATE SET airac_cycle = excluded.airac_cycle`);

  const flag = (v) => (v === "Y" ? 1 : v === "N" ? 0 : null);

  const mergeBase = db.transaction((rows) => {
    for (const b of rows) {
      const id = findAirport(b);
      if (!id) {
        stats.unmatched++;
        continue;
      }
      stats.matched++;
      nasrIdToAirport.set(`${b.SITE_NO}`, id);

      const status = nasrStatus(b);
      let magVar = num(b.MAG_VARN);
      if (magVar !== null && b.MAG_HEMIS === "W") magVar = -magVar;
      const elev = num(b.ELEV);

      updateAirport.run(
        status,
        status !== "closed" && b.FACILITY_USE_CODE === "PU" ? 1 : 0,
        b.TWR_TYPE_CODE.startsWith("ATCT") ? 1 : 0,
        b.COUNTY_NAME
          ? b.COUNTY_NAME.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())
          : null,
        magVar,
        elev === null ? null : Math.round(elev),
        id
      );

      for (const fuel of b.FUEL_TYPES.split(",")) {
        if (fuel.trim()) {
          insertFuel.run(id, fuel.trim());
          stats.fuel++;
        }
      }

      upsertInfra.run(
        id,
        flag(b.TRNS_STRG_HGR_FLAG),
        flag(b.TRNS_STRG_TIE_FLAG)
      );
      upsertOperational.run(id, b.EFF_DATE.replace(/\//g, "-"));
    }
  });

  console.log("Merging NASR airports...");
  mergeBase(readCsv("APT_BASE.csv"));

  const getRunwayEnd = db.prepare(
    `SELECT e.id, e.latitude_deg, e.longitude_deg FROM runway_ends e
     JOIN runways r ON r.id = e.runway_id
     WHERE r.airport_id = ? AND e.ident = ?`
  );
  const fillEnd = db.prepare(`
    UPDATE runway_ends SET
      heading_degT = COALESCE(?, heading_degT),
      latitude_deg = ?, longitude_deg = ?,
      displaced_threshold_ft = COALESCE(displaced_threshold_ft, ?),
      elevation_ft = COALESCE(elevation_ft, ?)
    WHERE id = ?`);
  const fillEndMinor = db.prepare(`
    UPDATE runway_ends SET
      displaced_threshold_ft = COALESCE(displaced_threshold_ft, ?),
      elevation_ft = COALESCE(elevation_ft, ?)
    WHERE id = ?`);
  const setSurface = db.prepare(`
    UPDATE runways SET surface = ?
    WHERE surface = 'unknown' AND airport_id = ?
      AND id IN (SELECT runway_id FROM runway_ends WHERE ident = ? OR ident = ?)`);

  const mergeRunways = db.transaction((ends, runways) => {
    // Runways first: only fill surfaces that are still "unknown".
    for (const r of runways) {
      const id = nasrIdToAirport.get(r.SITE_NO);
      const surface = nasrSurface(r.SURFACE_TYPE_CODE);
      if (!id || !surface) continue;
      const [a, b] = r.RWY_ID.split("/");
      stats.runwaySurfaces += setSurface.run(surface, id, a, b || a).changes;
    }

    for (const e of ends) {
      const id = nasrIdToAirport.get(e.SITE_NO);
      if (!id) continue;
      const end = getRunwayEnd.get(id, e.RWY_END_ID);
      if (!end) continue;
      const lat = num(e.LAT_DECIMAL);
      const lon = num(e.LONG_DECIMAL);
      const disp = num(e.DISPLACED_THR_LEN);
      const elev = num(e.RWY_END_ELEV);
      const elevRounded = elev === null ? null : Math.round(elev);
      if (end.latitude_deg === null && lat !== null && lon !== null) {
        // Our heading here was approximated from the runway number; NASR
        // true alignment replaces it when present.
        fillEnd.run(num(e.TRUE_ALIGNMENT), lat, lon, disp, elevRounded, end.id);
        stats.endsFilled++;
      } else {
        fillEndMinor.run(disp, elevRounded, end.id);
      }
    }
  });

  console.log("Merging NASR runways...");
  mergeRunways(readCsv("APT_RWY_END.csv"), readCsv("APT_RWY.csv"));

  console.log(`  Airports matched: ${stats.matched}`);
  console.log(`  Airports unmatched: ${stats.unmatched}`);
  console.log(`  Fuel rows: ${stats.fuel}`);
  console.log(`  Runway surfaces filled: ${stats.runwaySurfaces}`);
  console.log(`  Runway end coordinates filled: ${stats.endsFilled}`);
  db.close();
}

main();
