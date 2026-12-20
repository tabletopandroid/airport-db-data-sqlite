# CSV Import

Imports source CSV data into the packaged SQLite database.

Source of truth for data corrections is upstream OurAirports. This repo consumes those CSV exports.

## Script

- File: `scripts/import-csv.cjs`
- Default database: `dist/airports.sqlite`
- CSV directory: prefers `data/`, falls back to `tmp/` if all required CSVs exist there

Required CSV files:

- `airports.csv`
- `runways.csv`
- `airport-frequencies.csv`
- `countries.csv`

## Usage

Default database path:

```bash
node scripts/import-csv.cjs
```

Custom database path:

```bash
node scripts/import-csv.cjs /path/to/airports.sqlite
```

## What It Imports

### `airports`

- Upserts by `icao` (`ON CONFLICT(icao) DO UPDATE`)
- Requires: ident, name, latitude, longitude, country code (elevation is optional and may be NULL)
- Sets `type_source = 'ourairports'` and a derived `status` (not in OurAirports): `closed` when type is `closed`; `military` when the name looks military (Air Force, Air Base, Army Airfield, Naval Air, Marine Corps...) and is not a joint-use `A / B` name; `private` when the name contains "Private"; otherwise `operational`. This is a heuristic.
- `has_tower` is set to 1 for airports with a tower frequency
- Uses `countries.csv` to map `country_code` to country name

### `runways`

- Upserts by runway `id`
- Skips rows marked closed (`closed=1/true/yes`)
- Normalizes `surface` values (asphalt, concrete, grass, etc.)
- Writes to `runways.lighted` (boolean as `0/1`)

### `runway_ends`

- Built from `runways.csv` `le_*` and `he_*` columns
- Upserts runway-end rows after clearing existing ends for each runway
- Requires per-end: `ident` and a heading. If `heading_degT` is blank it is approximated from the runway number (`09` -> 90). Coordinates may be NULL when the source has none
- Surface codes such as `ASP`, `CON`, `GRS`, `GRE`, `EARTH` are normalized

### `frequencies`

- Groups by airport and upserts one row per airport in `frequencies`
- Maps types:
  - `ATIS -> atis`
  - `TWR -> tower`
  - `GND -> ground`
  - `CLD -> clearance`
  - `CTAF/UNIC/ATF/UNICOM -> unicom`
  - `APP -> approach`
  - `DEP -> departure`

## Column Mapping

### Airports CSV -> `airports`

| CSV Column      | DB Column      |
| --------------- | -------------- |
| `ident`         | `icao`         |
| `iata_code`     | `iata`         |
| `gps_code`      | `faa`          |
| `local_code`    | `local`        |
| `name`          | `name`         |
| `type`          | `type`         |
| `latitude_deg`  | `latitude`     |
| `longitude_deg` | `longitude`    |
| `elevation_ft`  | `elevation_ft` |
| `iso_country`   | `country_code` |
| `iso_region`    | `state`        |
| `municipality`  | `city`         |

### Runways CSV -> `runways`

| CSV Column      | DB Column                             |
| --------------- | ------------------------------------- |
| `id`            | `id`                                  |
| `airport_ident` | `airport_id` (lookup by airport ICAO) |
| `length_ft`     | `length_ft`                           |
| `width_ft`      | `width_ft`                            |
| `surface`       | `surface` (normalized)                |
| `lighted`       | `lighted`                             |

### Runways CSV -> `runway_ends`

| CSV Column                                                | DB Column                |
| --------------------------------------------------------- | ------------------------ |
| `le_ident` / `he_ident`                                   | `ident`                  |
| `le_heading_degT` / `he_heading_degT`                     | `heading_degT`           |
| `le_latitude_deg` / `he_latitude_deg`                     | `latitude_deg`           |
| `le_longitude_deg` / `he_longitude_deg`                   | `longitude_deg`          |
| `le_displaced_threshold_ft` / `he_displaced_threshold_ft` | `displaced_threshold_ft` |
| `le_elevation_ft` / `he_elevation_ft`                     | `elevation_ft`           |

## Expected Output

The script prints inserted/updated and skipped counts for:

- airports
- runways
- runway ends
- frequencies

## Typical Workflow

```bash
# 1) Ensure schema/database exists
npm run generate-db

# 2) Import CSV data
node scripts/import-csv.cjs

# 3) Build package artifacts
npm run build
```

For a full refresh from source CSVs:

```bash
npm run build:full
```

## FAA NASR merge

`scripts/import-nasr.cjs` runs after the OurAirports import (`npm run import-data` runs both). It reads `data/nasr/APT_BASE.csv`, `APT_RWY.csv` and `APT_RWY_END.csv` from the FAA 28-day NASR subscription (CSV_Data zip). Airports are matched by `ICAO_ID`, then by FAA identifier plus state, then by a unique FAA identifier. Airports outside NASR keep their OurAirports values.

| NASR | Database |
| --- | --- |
| An airport OurAirports marks `closed` stays closed; otherwise `ARPT_STATUS` (CI/CP), `OWNERSHIP_TYPE_CODE` (MA/MN/MR), `FACILITY_USE_CODE` | `airports.status`: closed, military (military owner and not public use), private (PR), else operational |
| `FACILITY_USE_CODE = PU` | `airports.is_public_use` |
| `TWR_TYPE_CODE` (ATCT*) | `airports.has_tower` (set when NASR says ATCT or a tower frequency exists) |
| `COUNTY_NAME`, `MAG_VARN`, `ELEV` (fills missing only) | `county`, `magnetic_variation` (west is negative), `elevation_ft` |
| `FUEL_TYPES` | `fuel_available` |
| `TRNS_STRG_HGR_FLAG`, `TRNS_STRG_TIE_FLAG` | `infrastructure.has_hangars`, `has_tie_downs` (`has_fbo` stays NULL: NASR has no FBO flag) |
| `EFF_DATE` | `operational.airac_cycle` (NASR effective date) |
| `APT_RWY.SURFACE_TYPE_CODE` | `runways.surface`, only where it was `unknown` |
| `APT_RWY_END` position, `TRUE_ALIGNMENT`, displaced threshold, elevation | `runway_ends`; position and true heading only where the end had no coordinates |

To refresh: download the new cycle, replace the three CSVs in `data/nasr/`, and run `npm run build:full`.

## Troubleshooting

### Database file not found

Create the database first:

```bash
npm run generate-db
```

### CSV file not found

Ensure required CSV files are present in `data/` (or `tmp/` fallback).

### Low insert counts

Common causes:

- missing required fields in source data
- airport identifier mismatches between CSVs
- closed runways being skipped by design
