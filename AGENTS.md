# AGENTS.md

> **Audience:** coding agents and contributors.
> **Goal:** Keep the airport SQLite data package correct, reproducible, and easy to publish.

## Project Overview

This repository builds and ships `airports.sqlite`, an airport database for the airport-db ecosystem.

- **Language:** JavaScript (ESM; the importer is CommonJS), Node 22 in CI.
- **Package manager:** `npm`.
- **Source data:** OurAirports CSVs in `data/`. OurAirports is the source of truth. Do not hand-edit airport, runway or frequency facts here; see `CONTRIBUTING.md`.
- **Pipeline:** `scripts/generate-db.js` creates the empty schema, `scripts/import-csv.cjs` fills it from the CSVs, `scripts/build-entry.js` copies the runtime helper. Details are in `docs/`.
- **Release:** manual, with Changesets and `npm publish` (see `docs/publishing.md`).

## Setup Commands

```bash
npm ci                 # install
npm run build:full     # create the schema, import the CSVs, copy the entry (about 1-2 minutes)
npm run lint           # ESLint
npm test               # tests against dist/airports.sqlite
```

`npm run build:full` rewrites `dist/airports.sqlite`, which is tracked. Only commit a rebuilt database when the change is meant to ship a new database (a data sync or an importer change), never as a side effect of running tests.

CI (`.github/workflows/ci.yml`) runs on pull requests. To save Actions minutes it skips everything for docs-only changes and rebuilds the DB (about 80 s) only when `data/`, `scripts/` or `package*.json` change; otherwise the tests read the committed DB. The `Build, lint, and test` check always reports.

## Tests

Tests use the built-in `node:test` runner and live in `test/*.test.js`. They are black-box checks on the built database, so run `npm run build:full` first. Set `AIRPORTS_DB` to test a database built somewhere else.

- `test/database.test.js` holds checks that are true for any correct import: schema, row-count floors, integrity, well-known airports.
- `test/import-mapping.test.js` holds checks on how values are mapped: frequency codes, surface codes, runway end headings, the status heuristic.

### Testing Rules

- **Every importer change ships with a test** that fails without the change.
- **Test behavior, one behavior per test**, and name the test for what should happen.
- **Row counts are floors, not exact values.** A normal data refresh must not break a test.
- **Never fix a failing data assertion by loosening it** unless the source data really is that way. If it is, say so in the test.
- **No network, no real services.** Tests read the local database only.
- **Do not weaken a test to make it pass.** Fix the code or report the conflict.

## Guidelines

- **Smallest change that solves the problem.** Match the existing patterns. No drive-by refactors or formatting churn; open an issue instead.
- **Keep `docs/` in sync** with importer and schema changes (`docs/csv-import.md`, `docs/schema.md`).
- **Dependencies:** pin exact versions for new ones and run `npm audit`.
- **Never commit secrets** (tokens, `.env`). Publishing credentials stay on the owner's machine.

### Git & Commit Messages

Use **Conventional Commits**: `<type>(scope): short summary`.

- Types: feat, fix, refactor, perf, docs, test, chore, build, ci, sync
- Summary <= 72 characters, imperative mood, no emojis, do not mention AI.
- Scope examples: import, schema, db, ci, docs.

### Branching & Pull Requests

- **Never commit or push directly to `main`.** Work on a branch and open a pull request.
- Every request gets a tracking issue and every PR closes one. Put `Closes #N` on its own line in the PR description. Name branches `<issue-number>-<short-slug>`.
- Issue titles are short and start with a verb ("Add CI, tests and auto-merge"). Put the detail in the body.
- Assign PRs to `fergatron`. Pick labels from the existing set.
- Never force-push, never delete branches, and never merge your own PR.
- **PRs that touch no protected path are merged by the `Auto Merge` workflow** (`.github/workflows/auto-merge.yml`). It squash-merges a PR when it is not a draft, targets `main`, has no conflict, `Build, lint, and test` passed on the current head, no other check failed, and no protected path changed. To hold a PR back, make it a draft. The owner reviews and merges PRs that touch a protected path.
- **Protected paths** (the same list is in `.github/CODEOWNERS` and in the workflow):
  - `.github/workflows/*.yml` (CI and the merge gate itself)
  - `.github/CODEOWNERS`
  - `.changeset/config.json` and `scripts/github-release.js` (publishing)
  - Any file that holds secrets, if one is added later. Add it to all three lists in the same PR.
- A PR that adds a Changeset (`npm run changeset`) is needed for any change to what ships in `dist/`; docs, tests and CI changes need none.

### Working Efficiently

- Re-run only what failed while fixing. Run `npm run build:full`, `npm run lint` and `npm test` once before pushing.
- Make at most 3 fix attempts per failing check, then stop and report what was tried.
