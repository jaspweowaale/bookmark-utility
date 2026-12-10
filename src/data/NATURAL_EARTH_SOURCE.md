# Natural Earth world map data — source, license, and processing

## Source

- **Upstream dataset**: Natural Earth, "Admin 0 – Countries", 1:50m
  cultural vectors, version **5.1.1**.
- **Fetched from**: the official Natural Earth Vector GitHub mirror,
  `https://github.com/nvkelso/natural-earth-vector`, specifically
  `geojson/ne_50m_admin_0_countries.geojson` (raw file fetched
  2026-12-10). This is the GeoJSON export of the same 5.1.1 shapefile
  distributed from `naturalearthdata.com/downloads/50m-cultural-vectors/`.

## Country vs. map-unit geometry — why "countries", not "map_units"

Natural Earth publishes the same boundaries at two granularities. Both
were fetched and compared before choosing:

- `ne_50m_admin_0_map_units.geojson` (265 features) splits some single
  ccTLD-level entities into multiple map units that don't correspond to a
  distinct domain country code — most notably the United Kingdom (as four
  separate units: England/Scotland/Wales/Northern Ireland, each with
  `ISO_A2: "-99"`) and Portugal (mainland/Madeira/Azores). That split
  would have required re-merging them back into one shape to match this
  project's ccTLD-driven country model (`src/geography.js` groups by
  recognized ccTLD, e.g. everything under `.uk` is one "United Kingdom"
  bucket).
- `ne_50m_admin_0_countries.geojson` (242 features) already represents the
  UK and Portugal as single shapes, while still correctly keeping
  distinct dependent territories that DO have their own ccTLD as separate
  features (Hong Kong `HK`, Taiwan, Bermuda, Cayman Islands, Isle of Man,
  Jersey, Guernsey, and similar) — this is the better match for this
  project's "one bucket per recognized ccTLD" model and is what was used.

## Known data quirks handled in code (`src/worldmap.js`)

- **Taiwan's `ISO_A2` is `"CN-TW"`**, not a plain `"TW"` — Natural Earth's
  own convention for a disputed-status territory. Mapped to this
  project's `TW` code via an explicit alias, not a political statement.
- **France and Norway both have `ISO_A2: "-99"`** in this dataset — a
  known, longstanding upstream Natural Earth data quirk (not something
  this project introduced). Both are recovered via a name-based fallback
  (`ADMIN`/`NAME` field matched against this project's own country name
  list) rather than being dropped.
- **8 remaining `-99` features are genuinely unmapped on purpose**:
  Somaliland, Kosovo, Northern Cyprus, Indian Ocean Territories, Ashmore
  and Cartier Islands, and Siachen Glacier have no assigned ccTLD (or, for
  disputed territories, no ccTLD distinct from the entity whose official
  ccTLD already covers them in this project's `COUNTRY_TLDS` table) — they
  render as a neutral, unshaded, non-clickable-into-a-count shape on the
  map rather than being force-matched to a country. This is a pass-through
  of Natural Earth's own cartographic boundary conventions, not an
  editorial position on any territorial dispute, and is unrelated to (does
  not affect) this project's own ccTLD-to-country association logic.

## Processing applied (this project's own, not upstream Natural Earth output)

The raw upstream file carries 168 attribute columns per feature (multi-
lingual names, population/GDP estimates, map-label placement hints, etc.)
— almost none of it needed here. Processing applied, in order:

1. **Attribute stripping**: kept only `ISO_A2`, `ISO_A3`, `NAME`, `ADMIN`
   per feature; dropped the other ~164 columns.
2. **Geometry simplification**: a hand-written, closed-ring-safe
   Douglas-Peucker simplification (tolerance 0.05°, ≈5.5 km at the
   equator) — no external library; this project does not have a bundler
   or npm dependency tree, so a vendored simplification library was not
   an option without a larger, unapproved tooling change. A ring-closure
   safety check (every simplified ring must keep ≥4 points, falling back
   to the unsimplified ring otherwise) avoids corrupting small islands'
   geometry, which a naive open-curve Douglas-Peucker applied to a closed
   ring can do. Reduced total coordinate points from 99,613 to 31,977
   (−67.9%).
3. **Coordinate precision rounding**: 3 decimal degrees (≈111 m at the
   equator) — far finer than visible at the on-screen map sizes this
   project renders, but avoids any visible seams between adjacent
   countries' shared borders.

## Package-size impact

| | Size |
|---|---|
| Upstream `ne_50m_admin_0_countries.geojson` (242 features, full attributes) | 3.08 MB |
| After attribute stripping + rounding only | 1.65 MB |
| **After attribute stripping + simplification + rounding (what's bundled)** | **0.56 MB** |

242 country/territory features, 31,977 total coordinate points.

## License

Natural Earth data is dedicated to the **public domain**. Per
`naturalearthdata.com/about/terms-of-use/`: "No permission is needed to
use Natural Earth. Crediting the authors is unnecessary" — usable "in any
manner, including modifying the content and design, electronic
dissemination, and offset printing" for personal, educational, and
commercial purposes, with no attribution requirement. This document exists
for provenance/traceability, not because attribution is legally required.

## Reproducing or updating this file

The processing script used to produce `ne_50m_admin0_countries.geojson`
from the upstream raw file is not committed (it was a one-off Node
scratch script, not part of this project's build pipeline) — to refresh
this asset from a newer Natural Earth release, re-fetch
`ne_50m_admin_0_countries.geojson` from the source above and re-apply the
same three processing steps.
