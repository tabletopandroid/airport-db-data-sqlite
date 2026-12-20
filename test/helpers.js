import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

/**
 * Path of the database under test. CI builds it with `npm run build:full`.
 * Set AIRPORTS_DB to test a database built somewhere else.
 */
export const DB_PATH =
  process.env.AIRPORTS_DB || path.join(root, "dist", "airports.sqlite");

/** Opens the database under test read-only so a test can never change it. */
export function openDb() {
  return new Database(DB_PATH, { readonly: true, fileMustExist: true });
}

/**
 * Marks a test that needs the import fixes from PR #2 (frequency codes, surface
 * codes, status heuristic). Remove the spread once that PR is merged.
 */
export const AFTER_IMPORT_FIXES = {
  todo: "needs the import fixes from PR #2; remove this marker once it is merged",
};
