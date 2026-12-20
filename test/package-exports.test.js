import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(
  fs.readFileSync(path.join(root, "package.json"), "utf8")
);

describe("package exports", () => {
  it("exports the database file as ./sqlite", () => {
    assert.equal(pkg.exports["./sqlite"], "./dist/airports.sqlite");
  });

  it("ships the exported database file in the package", () => {
    assert.ok(pkg.files.includes("dist"));
    assert.ok(fs.existsSync(path.join(root, pkg.exports["./sqlite"])));
  });
});
