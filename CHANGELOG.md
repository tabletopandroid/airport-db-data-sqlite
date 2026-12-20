# @tabletopandroid/airport-db-data-sqlite

## 0.3.0

### Minor Changes

- 4fb218d: Fix CSV import gaps: map OurAirports frequency codes (TWR/GND/APP/DEP/CLD/UNIC), normalize runway surface codes, keep runway ends without coordinates, keep airports without elevation, and populate `status`, `type_source` and `has_tower`. `airports.elevation_ft` and `runway_ends.latitude_deg/longitude_deg` are now nullable.
- Updated dataset from OurAirport and including FAA NASR dataset.
- f393791: Merge FAA NASR data for US airports: accurate `status` and `is_public_use` (military/private/closed), `has_tower`, county, magnetic variation, fuel types, hangar and tie-down flags, runway end coordinates and true headings.

## 0.2.1

### Patch Changes

- Restore import dependency and refresh generated database up to 69,000 airports.

## 0.2.0

### Minor Changes

- Added runway_ends table and refactored the supporting scripts. Also added more automation when publishing.
