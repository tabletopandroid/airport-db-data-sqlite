import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { AFTER_IMPORT_FIXES, openDb } from "./helpers.js";

/**
 * How the import maps OurAirports values: frequency type codes, surface codes,
 * runway end headings and the derived airport status. These read the built
 * database, so they exercise `scripts/import-csv.cjs` without importing it.
 */
describe("import mapping", AFTER_IMPORT_FIXES, () => {
  let db;
  before(() => {
    db = openDb();
  });
  after(() => db.close());

  const scalar = (sql, ...params) => db.prepare(sql).pluck().get(...params);
  const status = (icao) => scalar("SELECT status FROM airports WHERE icao = ?", icao);

  describe("frequencies", () => {
    it("maps the TWR, GND, CLD, APP and DEP codes", () => {
      const row = db
        .prepare(
          "SELECT f.* FROM frequencies f JOIN airports a ON a.id = f.airport_id WHERE a.icao = 'KJFK'",
        )
        .get();
      assert.equal(row.tower, "119.1");
      // KJFK lists two GND rows; the importer keeps one of them.
      assert.ok(["121.9", "121.65"].includes(row.ground), `ground is ${row.ground}`);
      assert.equal(row.clearance, "135.05");
      assert.equal(row.approach, "125.7");
      assert.equal(row.departure, "135.9");
    });

    it("finds a tower frequency at thousands of airports", () => {
      assert.ok(scalar("SELECT COUNT(*) FROM frequencies WHERE tower IS NOT NULL") > 2000);
    });

    it("flags exactly the airports with a tower frequency as has_tower", () => {
      assert.equal(
        scalar(
          `SELECT COUNT(*) FROM airports a LEFT JOIN frequencies f ON f.airport_id = a.id
           WHERE (a.has_tower = 1) <> (f.tower IS NOT NULL)`,
        ),
        0,
      );
    });
  });

  describe("surfaces", () => {
    it("maps the ASP code to asphalt", () => {
      const surface = scalar("SELECT surface FROM runways WHERE id = 244967");
      assert.equal(surface, "asphalt");
    });

    it("leaves fewer than 15% of runways as unknown", () => {
      const share = scalar("SELECT AVG(surface = 'unknown') FROM runways");
      assert.ok(share < 0.15, `unknown share is ${share}`);
    });
  });

  describe("runway ends", () => {
    it("keeps ends that have a heading but no coordinates", () => {
      const withoutCoordinates = scalar(
        "SELECT COUNT(*) FROM runway_ends WHERE latitude_deg IS NULL AND heading_degT IS NOT NULL",
      );
      assert.ok(withoutCoordinates > 0);
    });
  });

  describe("airport status", () => {
    it("marks an air force base military", () => {
      assert.equal(status("KSUU"), "military");
    });

    it("marks a marine corps air station military", () => {
      assert.equal(status("KNKX"), "military");
    });

    it("marks a major civil airport operational", () => {
      assert.equal(status("KJFK"), "operational");
    });

    it("marks closed airports closed", () => {
      const notClosed = scalar("SELECT COUNT(*) FROM airports WHERE type = 'closed' AND status <> 'closed'");
      assert.equal(notClosed, 0);
    });

    it("does not mark a joint-use civil and military airport military", () => {
      const jointUse = scalar(
        "SELECT COUNT(*) FROM airports WHERE name LIKE '%/%' AND name LIKE '%Air Force%' AND status = 'military'",
      );
      assert.equal(jointUse, 0);
    });

    it("gives every airport a status", () => {
      assert.equal(scalar("SELECT COUNT(*) FROM airports WHERE status IS NULL"), 0);
    });
  });
});
