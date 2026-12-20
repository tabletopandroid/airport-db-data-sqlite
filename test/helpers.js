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
