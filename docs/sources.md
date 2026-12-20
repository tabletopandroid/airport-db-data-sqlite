# Data Sources

- **OurAirports** (primary source, canonical for all airport, runway and frequency data)
  - Website: https://ourairports.com/
  - Data repository: https://github.com/davidmegginson/ourairports-data
  - Data downloads: https://ourairports.com/data/
- **FAA NASR Subscription** (US airports: use/ownership status, fuel, hangars, tie-downs, county, magnetic variation, tower, runway end positions; see [csv-import.md](./csv-import.md))
  - Current import: cycle effective 2026-11-26 (`data/nasr/`)
  - https://www.faa.gov/air_traffic/flight_info/aeronav/aero_data/NASR_Subscription/

Corrections to airport, runway or frequency facts go upstream to OurAirports first. See [CONTRIBUTING.md](../CONTRIBUTING.md).
