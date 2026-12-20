---
"@tabletopandroid/airport-db-data-sqlite": minor
---

Fix CSV import gaps: map OurAirports frequency codes (TWR/GND/APP/DEP/CLD/UNIC), normalize runway surface codes, keep runway ends without coordinates, keep airports without elevation, and populate `status`, `type_source` and `has_tower`. `airports.elevation_ft` and `runway_ends.latitude_deg/longitude_deg` are now nullable.
