# Public Suffix List data — source, license, and processing

## Source

- **Upstream**: the official Public Suffix List, `https://publicsuffix.org/list/public_suffix_list.dat`.
- **Fetched**: 2026-12-11, directly from the canonical URL (not a mirror),
  per the file's own header instruction ("Please pull this list from, and
  only from https://publicsuffix.org/list/public_suffix_list.dat").
- **Upstream VERSION**: `2026-12-08_20-45-04_UTC`
- **Upstream COMMIT**: `46320cb23b6d1c992705ca025e47ff1ec3e2e3a5`
- **License**: Mozilla Public License, v. 2.0 — `https://mozilla.org/MPL/2.0/`.
  The license header from the upstream file is preserved verbatim in
  `public-suffix-list.js`'s own header comment, alongside this provenance
  record. No modification to the *content* of the rules themselves, only
  reformatting (see Processing below).

## What's included

Both the `===BEGIN ICANN DOMAINS===` section (6,953 rules — real-world
ccTLD/gTLD registry suffixes like `co.uk`, `com.vn`) and the
`===BEGIN PRIVATE DOMAINS===` section (3,622 rules — registrable
sub-platforms like `github.io`, `blogspot.com`, `herokuapp.com`) are
combined into one dataset. This project has no need to distinguish "ICANN"
from "private" suffixes — both answer the same question this project
actually asks ("where is the registrable-domain boundary for this
hostname?"), and the previous hand-maintained `MULTI_PART_SUFFIXES` set
already included `github.io` (a private-section entry) alongside ccTLD
suffixes (ICANN-section entries) for exactly this reason.

## Processing

A one-off Node script (not committed — it's a simple, throwaway text
transform, not part of the build) parsed the raw `.dat` file:

1. Strip comment lines (`//...`) and blank lines.
2. Classify each remaining rule line:
   - A line starting with `!` is an **exception** (e.g. `!city.kawasaki.jp`
     — this exact domain is *not* part of the suffix it would otherwise
     match via a wildcard rule).
   - A line starting with `*.` is a **wildcard** (e.g. `*.ck` — any single
     label prepended to `ck` is itself a public suffix).
   - Everything else is a **plain** rule (e.g. `co.uk`, `github.io`).
3. Join each of the three categories with commas into one string per
   category (not a JS array literal) purely to minimize the bundled
   file's size — `.split(',')` at import time is negligible cost.

No rule text itself was altered, added, or removed — this is a reversible
reformatting of the complete upstream data, not a curated subset like the
old `MULTI_PART_SUFFIXES`.

## Algorithm (`src/publicsuffix.js`)

Implements the standard Public Suffix List matching algorithm directly
(no third-party library): for a hostname's labels, check candidate
suffixes from longest to shortest; an exception match wins immediately
(its public suffix is one label shorter than the full match); a plain or
wildcard match wins at the first (longest) candidate that matches; if
nothing matches, the default rule applies (the last label alone is the
public suffix). The registered domain is the public suffix plus one
additional label to its left, when one exists.

## Regenerating

No build-time or runtime fetch of any kind — the data is static, bundled,
and versioned via this file's own upstream VERSION/COMMIT record. To
refresh it: re-download `https://publicsuffix.org/list/public_suffix_list.dat`,
re-run the same strip/classify/join steps described above, and update the
VERSION/COMMIT/fetch-date recorded both here and in
`public-suffix-list.js`'s own header comment.
