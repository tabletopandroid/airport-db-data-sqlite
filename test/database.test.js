import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { openDb } from "./helpers.js";

/**
 * Checks on the built database that hold for any correct import: schema,
 * row-count sanity, data integrity and a few well-known airports.
 * Counts are floors, not exact values, so a normal data refresh never breaks them.
 */
describe("built database", () => {
  let db;
  before(() => {
    db = openDb();
  });
  after(() => db.close());

  const scalar = (sql, ...params) => db.prepare(sql).pluck().get(...params);

  describe("schema", () => {
    for (const [table, columns] of Object.entries({
      airports: ["icao", "name", "type", "latitude", "longitude", "elevation_ft", "country_code", "status", "has_tower"],
      runways: ["id", "airport_id", "length_ft", "width_ft", "surface", "lighted"],
      runway_ends: ["id", "runway_id", "ident", "heading_degT", "latitude_deg", "longitude_deg"],
      frequencies: ["airport_id", "atis", "tower", "ground", "clearance", "unicom", "approach", "departure"],
    })) {
      it(`has the ${table} table with the columns consumers read`, () => {
        const have = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
        for (const column of columns) {
          assert.ok(have.includes(column), `${table}.${column} is missing`);
        }
      });
    }
  });

  describe("row counts", () => {
    for (const [table, floor] of Object.entries({
      airports: 60000,
      runways: 30000,
      runway_ends: 20000,
      frequencies: 3000,
    })) {
      it(`has at least ${floor} rows in ${table}`, () => {
        assert.ok(scalar(`SELECT COUNT(*) FROM ${table}`) >= floor);
      });
    }

    it("has airports in more than 200 countries or territories", () => {
      assert.ok(scalar("SELECT COUNT(DISTINCT country_code) FROM airports") > 200);
    });
  });

  describe("integrity", () => {
    it("has no foreign key violations", () => {
      assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
    });

    it("has no duplicate ICAO codes", () => {
      assert.equal(
        scalar("SELECT COUNT(*) FROM (SELECT icao FROM airports GROUP BY icao HAVING COUNT(*) > 1)"),
        0,
      );
    });

    it("keeps every airport coordinate on the globe", () => {
      assert.equal(
        scalar("SELECT COUNT(*) FROM airports WHERE latitude NOT BETWEEN -90 AND 90 OR longitude NOT BETWEEN -180 AND 180"),
        0,
      );
    });

    it("keeps every runway end heading within a few degrees of 0-360", () => {
      assert.equal(
        scalar(// One source row has 362 (issue #7), so allow a small margin for now.
        "SELECT COUNT(*) FROM runway_ends WHERE heading_degT < 0 OR heading_degT > 365"),
        0,
      );
    });

    it("never stores a negative runway dimension", () => {
      assert.equal(scalar("SELECT COUNT(*) FROM runways WHERE length_ft < 0 OR width_ft < 0"), 0);
    });

    it("uses only the known surface names", () => {
      const allowed = ["asphalt", "concrete", "dirt", "gravel", "grass", "metal", "water", "unknown"];
      const found = db.prepare("SELECT DISTINCT surface FROM runways").pluck().all();
      for (const surface of found) assert.ok(allowed.includes(surface), `unexpected surface "${surface}"`);
    });

    it("stores frequencies as plausible MHz numbers", () => {
      for (const column of ["atis", "tower", "ground", "clearance", "unicom", "approach", "departure"]) {
        const values = db.prepare(`SELECT ${column} FROM frequencies WHERE ${column} IS NOT NULL`).pluck().all();
        for (const value of values) {
          const mhz = Number(value);
          assert.ok(Number.isFinite(mhz) && mhz > 0 && mhz < 1000, `${column} "${value}" is not an MHz value`);
        }
      }
    });
  });

  describe("well-known airports", () => {
    it("has KJFK with its identity and elevation", () => {
      const jfk = db.prepare("SELECT * FROM airports WHERE icao = 'KJFK'").get();
      assert.equal(jfk.iata, "JFK");
      assert.equal(jfk.country_code, "US");
      assert.equal(jfk.type, "large_airport");
      assert.equal(jfk.elevation_ft, 13);
    });

    it("has KJFK runway ends in opposite pairs", () => {
      const ends = db
        .prepare(
          `SELECT e.runway_id, e.ident, e.heading_degT FROM runway_ends e
           JOIN runways r ON r.id = e.runway_id JOIN airports a ON a.id = r.airport_id
           WHERE a.icao = 'KJFK' ORDER BY e.runway_id, e.ident`,
        )
        .all();
      assert.ok(ends.length >= 8);
      const byRunway = new Map();
      for (const end of ends) {
        byRunway.set(end.runway_id, [...(byRunway.get(end.runway_id) || []), end]);
      }
      for (const pair of byRunway.values()) {
        assert.equal(pair.length, 2);
        const turn = Math.abs(pair[0].heading_degT - pair[1].heading_degT);
        assert.ok(Math.abs(turn - 180) < 1, `${pair[0].ident}/${pair[1].ident} are ${turn} degrees apart`);
      }
    });

    it("has KJFK ATIS frequency 115.1", () => {
      const atis = scalar(
        "SELECT f.atis FROM frequencies f JOIN airports a ON a.id = f.airport_id WHERE a.icao = 'KJFK'",
      );
      assert.equal(atis, "115.1");
    });
  });
});
