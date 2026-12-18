# Release Plan — Cross-Browser Compatibility & Distribution

**Status: SUPERSEDED BY ACTUAL RELEASE. Read this section first, the rest
of this document is historical pre-release planning kept for context.**

**Actual status as of 2026-12-09, current version 0.1.4:**
- **GitHub**: repo `jaspweowaale/bookmark-utility` is **public**, MIT
  licensed (`LICENSE` present, resolving decision #1 below). Releases
  `v0.1.0` through `v0.1.4` tagged and published, each with both
  distribution zips attached.
- **Chrome Web Store**: item `bfahgnooieoofmmnoaeacpoflppnmcbe`,
  publisher `83b0266d-ce85-4c40-82bf-6ee3fd4e43b1` — **v0.1.4 PUBLISHED at
  100%**; **v0.1.5 submitted 2026-12-09, PENDING_REVIEW** (confirmed via
  `status` API: `publishedItemRevisionStatus` v0.1.4/100% unchanged,
  `submittedItemRevisionStatus` v0.1.5/PENDING_REVIEW — both present,
  upload reported `uploadState: SUCCEEDED`, publish reported
  `state: PENDING_REVIEW`). Store listing text/screenshots are NOT updated
  by this submission — no public API for listing content; still a manual
  Developer Dashboard step. See `dist\store-assets\cws-listing-draft.md`
  (English, now mentions the Vietnamese interface) and
  `cws-listing-draft-vi.md` (Vietnamese draft) — both drafts only, pending
  a native Vietnamese review before pasting into the dashboard.
- **Microsoft Edge Add-ons**: decision #2 below (Chrome vs Edge vs both)
  was resolved as **Chrome-only** — Edge was never submitted. Edge users
  install the same unpacked extension or (per `tests\EDGE_COMPATIBILITY.md`)
  it runs identically on branded Edge; just not listed on Edge's own store.
- **HolisticData.com**: live at `https://holisticdata.com/bookmark-utility/`,
  download/release links point at the current GitHub release.
- **Package contents** (decision #3): resolved as a trimmed per-distribution
  zip (`bookmark-utility-extension-vX.Y.Z.zip` /
  `-portable-vX.Y.Z.zip`), not the whole repo — built by
  `package-release.ps1`.
- Decision #4 (timing) is moot — this already shipped.

**Actual status as of 2026-12-10, current version 0.1.5 (update, not a
rewrite of the 2026-12-09 block above):**
- **Chrome Web Store**: re-checked via the same read-only `status` API
  call (`N:\scripts\cws_release.py status`, via `ssh hermes`) — **v0.1.5 is
  now `PUBLISHED` at 100% deployment**. There is no
  `submittedItemRevisionStatus` in the response at all, meaning the
  review that was `PENDING_REVIEW` on 2026-12-09 has completed and gone
  live; nothing else changed (no new upload/publish performed this
  check — read-only only).
- **v0.1.6 Stage 1 (scan visibility/usability) is in development, not
  released.** Committed locally only: git HEAD `103516d` ("v0.1.6 Stage 1:
  persistent frog scan-progress bar + button rename"), working tree
  otherwise clean. No tag, no GitHub push, no rebuild of the distributable
  zips, no website/CWS changes for this work yet. See
  `HANDOVER_20261210.md` for the full handover record (machine move,
  laptop→desktop) and the planned Stage 2/3/4 roadmap.

**Update (2026-12-10, desktop session): Stage 1 closed (frog bar visually
approved), Stage 2 implemented.** Interactive statistics (Bookmarks/
Folders/Unique URLs/Duplicate groups) and the shared group-operations
toolbar (Select Entire Group/Copy URLs/Copy Titles+URLs/Backup Selected/
Move Selected to Folder in the extension) are implemented in both
distributions, unit-tested (87/87, including new `tests/unit/groups.test.js`)
and live-verified via CDP in both distributions, both producing real
screenshots preserved at
`screenshots/stage2-groups/`. Full spec preserved at `STAGE2_SPEC.md`; see
`CHANGELOG.md`'s Stage 2 entry for the implemented feature list. Committed
locally only — still no tag, no GitHub push, no rebuild of the
distributable zips, no website/CWS changes.

**Version renumbering (2026-12-10, confirmed): the next public release is
`1.0.2`, replacing the previously planned `0.1.6`.** This is a decision
made outside this session, confirmed before Stage 3 began. `manifest.json`
and the About dialog's `APP_VERSION` are updated to `1.0.2`; `CHANGELOG.md`'s
in-development Stage 1/2/3 headings are renumbered from `0.1.6` to `1.0.2`
to match (their content is unchanged, only the version label). This does
NOT touch any already-published history: `0.1.0` through `0.1.5` remain
exactly as released, and no existing git commit, tag, or GitHub release is
altered.

**Update (2026-12-10, same session): Stage 3 (interactive analytics)
implemented.** A new Analytics view in both distributions (extension tab;
portable workflow step) covers all eight required distributions (domain
extension, registered domain, subdomain, most-bookmarked domains,
bookmark health, duplicates, folder size, HTTP vs HTTPS), each rendered as
a clickable donut or bar chart reusing Stage 2's group-management
mechanism unchanged. New pure modules `src/domains.js`/`src/analytics.js`/
`src/charts.js`. 109/109 unit tests (22 new). Live-verified via CDP in
both distributions with real seeded data, light and dark mode; screenshots
preserved at `screenshots/stage3-analytics/`. Full spec preserved at
`STAGE3_SPEC.md`; see `CHANGELOG.md`'s `1.0.2` Stage 3 entry for detail.
**Update (2026-12-10, same session): Stage 4 (geography + website activity
classification) partially implemented.** Website activity classification
is fully implemented and verified (both distributions): automatic
deterministic classification, a new "Category" column with manual
per-bookmark correction and persistent custom categories, and a clickable
analytics chart. Geographical analytics is implemented as country-code-
domain association (bookmark counts/percentages per country, an "Unknown/
unassigned" bucket, click-to-group navigation, a clear disclosure note) —
**but the actual interactive visual world map (zoom/pan/country shading)
is deferred**, per the Stage 4 spec's own instruction to evaluate existing
bundled assets first and request approval before introducing a new map
dataset. This project has no existing locally-bundled map/boundary-
geometry asset (confirmed by searching `icons/`/`branding/` and the whole
repo for map/geojson/topojson files — none found), so rendering actual
country shapes needs a new dataset the user has not yet chosen or
approved. Options presented for that decision (asked, not yet answered as
of this entry): (a) a small, hand-written low-fidelity world map (a few
dozen simplified regions or per-country centroid markers) authored
directly for this project, zero licensing risk, lower visual fidelity;
(b) a specific named public-domain dataset such as Natural Earth 1:110m
(explicitly public domain, no attribution required) vendored as a local
static SVG/GeoJSON file, higher fidelity, needs the user's go-ahead to
add a new bundled asset of that size; (c) defer the visual map itself to
a later stage and ship Stage 4's country-list/percentage/navigation
functionality as the complete geographical feature for `1.0.2`. 123/123
unit tests (14 new); live CDP-verified in both distributions with real
seeded ccTLD/category data, light+dark; screenshots in
`screenshots/stage4-geography-categories/`. One explicit safety
verification performed per the spec: a cross-group selection scenario
(select in group A, navigate to an unrelated group B without clearing,
select there too, then Remove Selected) correctly showed the full
combined count in the confirmation dialog before any deletion — no
defect found. Committed locally only.

**Update (2026-12-10, same session, map-dataset decision resolved):**
Option (b) above was approved — Natural Earth 1:50m Admin 0 Countries,
vendored locally. Full source/version/license/processing/package-size
record in `src/data/NATURAL_EARTH_SOURCE.md`; summary in `CHANGELOG.md`'s
Stage 4 entry. The actual interactive world map (zoom/pan/reset, scroll-
wheel zoom, drag-to-pan, country shading by bookmark count, click-to-group
on both the map and the existing country list) is now implemented in both
distributions via new `src/worldmap.js` (native SVG, no library/CDN/
remote tiles). 133/133 unit tests (24 new total for Stage 4, up from the
123/123 recorded above — 10 more once `tests/unit/worldmap.test.js` was
added for the map's pure projection/geometry/country-code-resolution
logic). Live CDP-verified in both distributions: 242 country paths render
correctly from the bundled dataset in both the extension and the portable
app; zoom-in/zoom-out/reset were verified by reading the SVG's `viewBox`
attribute before and after each action (0.8x/1.25x/exact-reset, all
correct); the country list's click-to-group navigation was verified
working (e.g. clicking "Germany" in the list correctly entered that
country's group); light and dark mode both verified. One verification gap,
disclosed rather than hidden: a dedicated automated click DIRECTLY on a
rendered country shape (as opposed to its list row) was attempted and
is not independently confirmed by a passing automated check this
session — not because of an app defect, but because (a) this Chrome-for-
Testing build has no `SVGElement.click()` method (confirmed directly),
so the test needed a real simulated mouse click at the shape's bounding-
box center instead, and (b) Vietnam (the test target) is a thin, elongated
coastline shape whose bounding-box center can legitimately fall outside
its own filled area at whole-world zoom — a test-targeting precision
problem, not a functional one. The map path's click handler is wired
identically to the list row's (the exact same `onSelect` callback
reference), and that handler IS independently proven working via the list
click — so the map segment's own clickability is inferred with high
confidence from shared code, not directly re-confirmed pixel-for-pixel.
Worth a quick direct recheck in a future session with a geometrically
simpler/larger target country if a fully independent confirmation is
wanted; not currently blocking anything. 18 screenshots total in
`screenshots/stage4-geography-categories/` (11 from the categories/
geography-list pass, 7 from this map-specific pass: map overview, a
zoomed-in state, the list-fallback click-to-group, and dark mode, both
distributions). Committed locally.

**Update (2026-12-11, Stage 5A then 5B): interface polish, both
distributions.** Stage 5A was a pure visual-design exploration (standalone
prototype, `design Ideas/stage5a-prototype.html`, no production file
touched) that went through four correction rounds before being approved;
full itemized requirements in `design Ideas/STAGE5A_DESIGN_REQUIREMENTS.md`.
Stage 5B then applied that approved design to both real distributions —
see `CHANGELOG.md`'s Stage 5B entry for the itemized list (header/nav
restyle, status filters replaced with 5-way pill row both modes, 3-state
scan bar, sortable-column extension, adjustable sidebar/columns, Matomo-
style geography split, explicit light/dark theme toggle). 140/140 unit
tests (7 new — `tests/unit/scanbar.test.js`, verifying the 3-state machine
directly: running/summary/hidden, dismiss, re-scan-clears-dismissal, Stop
wiring). Live-CDP-verified in the extension with 8 seeded real bookmarks:
mode toggle, theme toggle (both explicit and the `prefers-color-scheme`
default path), 5-way and 8-way status filter pills, new HTTP-column sort,
sidebar drag-resize (a real synthetic mouse drag, not just a code read),
move-folder dropdown menu open/outside-click-close, Duplicates/Analytics/
Backups tabs, zero console errors. One gap disclosed, not hidden: a real
"Scan all" click could not be exercised headlessly — `chrome.permissions
.request()` for the optional http(s) host permission is gesture-gated
*and* shows a native Chrome permission bubble outside the page (not a
`Page.javascriptDialog`), which a headless CDP session has no way to
interact with; confirmed directly (button not disabled, click registers,
the awaited `request()` promise simply never resolves) — pre-existing in
unmodified `dashboard.js`, unrelated to this stage. The portable
distribution's actual `.exe` could **not** be rebuilt or functionally
tested this session: no Go toolchain was reachable (checked both this
desktop and `ssh hermes`/Bob's Mac — neither has one). The portable
`index.html`/`style.css`/`app.js` source changes were still verified for
correctness via a throwaway local static file server mirroring `main.go`'s
own routes (Node, already available) — CSS loads and renders correctly,
mode/theme toggles work, zero unexpected console errors beyond the
expected `/api/*` 404s from the absent backend.

**Update (2026-12-11, same day, Stage 5B verification): portable rebuilt
and verified against the real Go backend.** The Go toolchain was in fact
present on this desktop at `C:\Users\jaspe\GoPortable\go\bin\go.exe`
(go1.27.4) — the earlier "not reachable" finding was a transient check
failure, not a real gap; confirmed present and working this session.
`bookmarkutility-dev.exe` rebuilt via `build-dev.ps1` and exercised live
against a real imported bookmark file (8 entries, real network targets)
through the actual backend, not a substitute server. Confirmed working:
full scan lifecycle (running → percent climbing with real network
results → completed, frog bar then compact dismissible summary, exactly
per `src/scanbar.js`'s 3-state design), Select All Visible, sorting,
Analytics is a genuinely separate full-width `<section>` (not nested
inside the Scan step — DOM-checked directly), Duplicates group/keep/Apply,
and — solving a previously-documented gap (`tests/MANUAL_QA.md` listed
"remove/backup/recover" as still-manual) — a real Delete Selected →
`confirm()` dialog → accept → non-destructive working-collection change
→ Undo cycle, fully automated via event-driven CDP dialog handling (see
memory for the technique; reusable for future sessions). **Two real
defects found and fixed, both committed** (`d3c8c04`): the selection row's
"Export Selected as HTML/JSON" buttons were nested inside `.icon-toolbar`,
whose forced 26×26 icon sizing clipped/overlapped their text; and the
backup-selected message reused the extension's wording, telling portable
users to recover from a "Backups & Settings tab" that does not exist
there (it just downloads a JSON file) — both fixed, both re-verified
visually afterward. 140/140 unit tests still pass. Left running and open
in Brave (`http://127.0.0.1:<port>/`, printed by the dev build on launch)
for the project owner's own interactive testing.

**Update (2026-12-11, same day, final pre-release corrections): the
Analytics sub-tab deviation is now fixed, plus two more real findings.**

1. **Analytics sub-navigation implemented, both distributions.** Overview
   (health/duplicates/folder-size/HTTP-HTTPS), Domains (extension/
   registered-domain/subdomain/most-bookmarked), Geography (unchanged map
   + country list), Categories (website activity classification) — only
   the selected group renders at a time, exactly the grouping specified
   in the design doc. Pure display-grouping addition; every chart's own
   `compute()`/render function is byte-for-byte unchanged. Live-verified
   in both distributions (real imported data): correct 4/4/1/1 block
   split per group, subnav buttons correctly re-highlight on click.
2. **A real, previously-unnoticed bug found and fixed while verifying the
   Geography sub-tab: country map shading never actually rendered.** Every
   country showed the same flat default gray regardless of bookmark
   count — confirmed by reading `getComputedStyle(path).fill` directly:
   it equalled the CSS class default even though the path's own `fill`
   *attribute* held the correct `hsl(...)` value. Root cause: an SVG
   presentation attribute is author-cascade-outranked by any plain CSS
   class rule, and `.worldmap-country` has had a flat `fill` in its CSS
   since before Stage 5B (confirmed in the pre-5B `a3c7fbb` CSS too — this
   is not a Stage 5B regression, it is longstanding, undiscovered until
   this verification pass actually compared attribute vs. computed style).
   Fixed in `src/worldmap.js` by setting the color via inline style
   instead (which correctly wins). Also newly confirmed: a real synthetic
   click directly on a rendered country shape (not the list row) correctly
   enters that country's group, in both distributions — the previous
   session's "map click not independently pixel-confirmed" gap is closed.
3. **Clipboard copy (Copy URLs / Copy Titles+URLs) confirmed working via
   real automated interaction**, closing another previously-manual-only
   item: a genuine synthetic mouse click (`Input.dispatchMouseEvent`, not
   a plain JS `.click()`) carries the user-activation
   `navigator.clipboard.writeText()` requires. Confirmed via the app's own
   success message in both distributions ("Copied N URL(s)..."). A
   separate attempt to also *read back* the clipboard for extra rigor hit
   an unrelated headless-only permission quirk (`Browser.grantPermissions`
   clipboard-read did not take); this does not affect the verified
   feature itself, only an optional extra check on top of it.
4. **Full Public Suffix List coverage implemented** — see `CHANGELOG.md`
   for detail. `tests/unit/domains.test.js` gained 4 new cases
   demonstrating genuine new capability (wildcard rules, exception rules,
   a ccTLD outside the old hand list) alongside the existing cases, all
   of which kept passing unchanged (same documented default-rule fallback
   behavior for a genuinely unrecognized suffix).

144/144 unit tests pass (4 new). Both distributions rebuilt
(`bookmarkutility-dev.exe`) and re-verified live after these fixes.
Committed locally.

**Outstanding work recorded for the next session (not started, do not
assume any of this is done):**
- Whether resized column/sidebar widths should persist across sessions,
  and whether a scan reaching 100% on its own should auto-collapse to the
  summary or pause briefly first, are both still open (Stage 5A design
  doc's own open items, not decided either way in Stage 5B).
- **Real-world usability testing** — every verification so far has used
  small synthetic/seeded fixtures (a handful to a few dozen bookmarks);
  none of Stages 1-4 have been exercised yet against a real, large,
  messy personal bookmark collection.
- **Final release preparation** — the full release checklist in
  `feedback_bookmark_utility_release_checklist` memory / this project's
  `CLAUDE.md` remains to do in its entirety for `1.0.2`: GitHub tag +
  release with both distribution zips, rebuilt
  `dist\portable-v1.0.2\`/`dist\extension-v1.0.2\` packages, Holistic Data
  product-page updates, release notes, and Chrome Web Store submission —
  none of this is authorized to start without explicit separate approval.

Committed locally only — still no tag, no GitHub push, no rebuild of the
distributable zips, no website/CWS submission. This project's own
`CLAUDE.md` ("Every functional change touches seven things") and the
`feedback_bookmark_utility_release_checklist` memory remain the
authoritative release checklist; for `1.0.2` specifically that means:
GitHub tag + release with both distribution zips, rebuilt
`dist\portable-v1.0.2\`/`dist\extension-v1.0.2\` packages, updated
Holistic Data product-page download links/screenshots, updated release
notes, and a new Chrome Web Store submission. Added to that checklist for
this release specifically: a **manual clipboard-permission verification**
acceptance item — `navigator.clipboard.writeText()` requires a focused,
real user-gesture context that this session's headless CDP automation
cannot grant (observed directly this session: the call correctly failed
with "Document is not focused" under automation), so Copy URLs/Copy
Titles+URLs must be manually clicked once in a real, interactive browser
window before this release ships, per the Stage 3 spec's "Safety" section.
**A second acceptance item added this session (Stage 4)**: `src/domains.js`'s
`MULTI_PART_SUFFIXES` list is a deliberately bounded ~80-entry set of
common multi-part public suffixes (`.co.uk`, `.com.vn`, etc.), not the
full ~9000-entry Mozilla/IANA Public Suffix List — a domain under an
unlisted multi-part suffix is read with the wrong registered-domain
boundary (disclosed in that file's own comments). Retained as an open
acceptance item: expand this list (or adopt a vendored PSL subset, itself
requiring the same approval process as the world-map dataset) if broader
coverage is needed before relying on the Registered Domain/Geography
analytics for a collection with many non-English or less-common ccTLD
bookmarks. Selection-safety-after-group-change was verified this session
with no defect found (see the Stage 4 entry above) — closed, not an open
acceptance item.

**v0.1.5 update (2026-12-09): Vietnamese localization.** Both distributions
now support English/Vietnamese (System default / English / Tiếng Việt),
selectable from a header dropdown in the dashboard and portable UI, shared
by the popup via the same persisted preference. Browser-level extension
metadata (name/description shown in chrome://extensions) follows
`_locales/en` and `_locales/vi` via `default_locale`. Vietnamese strings are
a source-informed draft (see the localization handoff's VN_STYLE_GUIDE) —
not independently native-reviewed; flag for a native pass before relying on
it for anything legally sensitive (e.g. the CWS listing text). GitHub
release and portable/extension zips for v0.1.5 were built and published;
CWS: v0.1.5 submitted 2026-12-09 (same already-built, already-published
zip — sha256 `6b6216db...`, verified byte-identical to the GitHub release
asset before upload, no rebuild), `PENDING_REVIEW`, v0.1.4 stays published
meanwhile. **Store listing text/screenshots were not touched** — the CWS
API has no listing-content endpoint; updating the description to mention
Vietnamese, and adding/swapping screenshots to show the Vietnamese
interface, both require the manual Developer Dashboard "Store listing"
tab (drafts ready in `dist\store-assets\cws-listing-draft.md` /
`cws-listing-draft-vi.md` and `dist\store-assets\vi-extension-dashboard.png`
/ `vi-portable-dashboard.png`).

**Update (2026-12-11, Stage 5C: final design corrections + release prep).**
Full spec preserved at `STAGE5C_SPEC.md`; see `CHANGELOG.md`'s Stage 5C
entry for the itemized implementation list (clickable stats replacing the
redundant filter checkboxes, one context-aware Scan button in both
distributions, Analytics confirmed as a fully separate workspace, long
instructional paragraphs converted to info-popovers). Verified live via
CDP in both distributions, not just read from source: Analytics is
`display:none` when inactive; the Scan button's label/tooltip/scope
updates correctly through the full selected > folder > group > all
precedence chain including nested-subfolder inclusion; clicking a
clickable stat or a folder never changes `selectedIds` (0 selected before
and after); the old filter/selection checkboxes are confirmed absent from
the DOM. Full regression suite re-run and passing (144/144) after every
batch of changes.

**Release packages built and verified from the actual release build
(`build-release.ps1`, not the dev build) via `package-release.ps1`:**
- `dist\bookmark-utility-extension-v1.0.2.zip` — 369,895 bytes, SHA-256
  `DAA56630AA8D7B3FABAC1C2061456337DCCB5A097BB15C12B56FA87E07BDFCB1`.
  44 files; `manifest.json` version confirmed `1.0.2`.
- `dist\bookmark-utility-portable-v1.0.2.zip` — 6,492,538 bytes, SHA-256
  `27CC1EC43AF5DCB8FEB9B51B73FF952D601F4D5F528BF203EF7F78277F064213`.
  Release `bookmarkutility.exe`: 11,778,560 bytes.

Both packages smoke-tested as the actual packaged artifacts (extension
extracted and loaded via CfT; portable backend launched with
`-ExePath` pointed explicitly at the release exe, not the default dev
build) — Scan button label and Analytics sub-nav both confirmed correct,
zero console errors in either.

**CWS screenshots refreshed** (`dist\store-assets\{simple,advanced,
duplicates,folder-management}-{light,dark}.png`, 1280x800, from the actual
packaged extension) — captured with bookmarks created via
`chrome.bookmarks.create()` and results seeded directly into the
`bookmark-manager` IndexedDB `results` store (keyed by the same real
`crawler`/`storage.js` shape the app itself writes), **not from a real
scan** — `chrome.permissions.request()`'s native OS-level prompt sits
outside the page and cannot be satisfied by headless CDP automation, a
known, unrelated, previously-confirmed gap (the scan mechanism itself is
verified elsewhere, live, against the portable app's real backend, which
has no such permission gate). Old pre-redesign screenshots overwritten.

**CWS status re-checked (read-only, 2026-12-11) via the same
`cws_release.py status` call as 2026-12-05/2026-12-09 — unchanged: v0.1.5
`PUBLISHED` at 100% deployment, no `submittedItemRevisionStatus` present.**
No upload or publish action taken.

**Release notes, website/product-page copy, GitHub release listing**
drafted at `RELEASE_DRAFT_v1.0.2.md` — drafts only, nothing deployed,
pushed, or submitted.

**Update (2026-12-11, same day): public release authorized and
executed.** All four publication steps completed and verified:

- **GitHub**: `main` pushed (`2876457..b2cb089`), tag `v1.0.2` pushed, and
  the release created at
  `https://github.com/jaspweowaale/bookmark-utility/releases/tag/v1.0.2`
  with both verified zips attached (confirmed via `gh release view
  --json assets`: extension 369,895 bytes, portable 6,492,538 bytes,
  `state: uploaded`). All prior releases (`v0.1.0`-`v0.1.5`) remain
  listed, untouched.
- **Chrome Web Store**: fresh pre-upload `status` check confirmed no
  conflicting `submittedItemRevisionStatus` (v0.1.5 `PUBLISHED`/100% only).
  `upload --expect-version 1.0.2` returned `uploadState: SUCCEEDED`;
  `publish` returned `state: PENDING_REVIEW`. Final `status` check
  confirms both pieces of evidence agree:
  `publishedItemRevisionStatus` (v0.1.5, `PUBLISHED`, 100%, unchanged)
  **and** `submittedItemRevisionStatus` (v1.0.2, `PENDING_REVIEW`, 100%).
  **Listing text/screenshots were not touched via API** (no such
  endpoint) — see the manual Developer Dashboard steps in
  `dist\store-assets\cws-listing-draft.md`'s 2026-12-11 update.
- **Website** (`holisticdata.com`): homepage and
  `holisticdata.com/bookmark-utility/` updated via
  `/usr/local/sbin/deploy-site-content.py --site holisticdata --apply`
  (dry run first, confirmed `1 new, 5 changed, 0 already identical`,
  then applied; backups at
  `/root/site_deploy_backup_holisticdata_12112026_072228` on Hetzner;
  post-install verification `6/6` matched the manifest). Download links
  now point at `v1.0.2`; the extension row explicitly states the Chrome
  Web Store still serves v0.1.5 pending Google's review, with a direct
  v1.0.2 zip link offered meanwhile — no claim of CWS v1.0.2 availability
  before Google approves it. Three screenshots refreshed in place
  (`screenshot-1-simple-mode.png`, `-2-advanced-mode.png`,
  `-3-duplicate-cleanup.png`) and one new one added
  (`screenshot-3b-context-aware-scan.png`); `screenshot-4-sort-indicators
  .png`/`screenshot-5-vietnamese.png` left as-is (unaffected features).
  Verified live: homepage and product page both `200`, the new
  screenshot `200`, both v1.0.2 download links `200` with
  `Content-Length` matching the hashed zips exactly, "New in v1.0.2" copy
  present on both pages.
- Remote temp staging directory on Hetzner (`/tmp/bku-v102-deploy`)
  removed after a successful apply; the tool's own pre-apply backup
  under `/root/` was left in place, not touched.

Nothing further pending from this release's own scope. Any follow-up
(native Vietnamese review of CWS copy, a refreshed Vietnamese-interface
screenshot, promo-tile regeneration) is optional future work, not part
of this authorization — tracked at `V1.0.3_BACKLOG.md`.

**End-of-day checkpoint (2026-12-11, later same day): re-verified, no
rebuilds.** Git `main`/`origin/main` both at `f5b1cd4`, tag `v1.0.2` at
`b2cb089` (the Stage 5C code commit, not the later docs-only commit —
correct, a tag should point at the released code). GitHub release
`v1.0.2` still `Latest`, both assets still `uploaded` at their recorded
sizes. Website homepage and product page still `200` with v1.0.2
download links intact. **Chrome Web Store re-checked and changed since
the original submission: v1.0.2 is now `PUBLISHED` at 100% deployment**
(no `submittedItemRevisionStatus` at all — Google's review completed
between the original submission and this checkpoint, same fast turnaround
previously seen for v0.1.5). The Store listing's description text and
screenshots were still never touched via API (no such endpoint) — see
`dist\store-assets\cws-listing-draft.md`'s manual-dashboard addendum,
now tracked at `V1.0.3_BACKLOG.md` alongside the stale Vietnamese
website screenshot and the still-unreviewed Vietnamese translation copy.
Stopped one leftover project process before shutdown: the release
portable backend (`bookmarkutility.exe`, PID 4060, port 54536) opened
earlier in Brave for manual review — confirmed by path/port before
stopping, no other project-related processes found running.

**Update (2026-12-18): v1.0.3 released — Check for Updates, full seven-item
checklist completed and verified.** Source change: `src/about.js` gained a
manual "Check for Updates" link in the About dialog (shared by both
distributions) — checks `jaspweowaale/bookmark-utility`'s latest GitHub
release against the running version, only when clicked, no automatic or
background check. `go build`/`go vet`/`go test` all clean (no new vet
findings beyond the pre-existing ones). No screenshot refresh needed —
confirmed none of the website/CWS screenshots (`simple`/`advanced`/
`duplicates`/`folder-management`) depict the About dialog.
- **GitHub**: commit `5c47cb9` pushed to `main`, tag `v1.0.3` pushed,
  release created at
  `https://github.com/jaspweowaale/bookmark-utility/releases/tag/v1.0.3`
  with both zips attached and verified `state: uploaded` (extension
  370,739 bytes sha `92ac1179...`, portable 6,493,803 bytes sha
  `e7b2aaee...` — both independently matched between the local build and
  the uploaded GitHub asset). All prior releases remain listed, untouched.
- **Portable + extension packages**: rebuilt via `package-release.ps1`
  (which itself calls `build-release.ps1`) — `dist\portable-v1.0.3\`,
  `dist\extension-v1.0.3\`, `bookmark-utility-portable-v1.0.3.zip`,
  `bookmark-utility-extension-v1.0.3.zip`. Release exe byte-scanned for
  the developer username/path — 0 hits, same as every prior release.
- **Chrome Web Store**: fresh pre-upload `status` confirmed clean state
  (v1.0.2 `PUBLISHED`/100%, no conflicting submission). `upload
  --expect-version 1.0.3` → `uploadState: SUCCEEDED`. `publish` →
  `PENDING_REVIEW`. Final `status` check confirms both pieces of evidence
  agree: `publishedItemRevisionStatus` (v1.0.2, `PUBLISHED`, 100%,
  unchanged) **and** `submittedItemRevisionStatus` (v1.0.3,
  `PENDING_REVIEW`, 100%). Listing text/screenshots not touched via API
  (no such endpoint) — unchanged from the `V1.0.3_BACKLOG.md` manual-step
  note.
- **Website**: `holisticdata.com/bookmark-utility/` deployed via
  `deploy-site-content.py` (dry-run then `--apply`, both verified clean —
  1 file changed, 0 unexpected). Live-verified: "Current status — Public
  Release" (beta label removed — see below), the previously-stale
  "v0.1.5 live / v1.0.2 awaiting review" text corrected to the real,
  accurate v1.0.2/v1.0.3 status, both v1.0.3 download links return live
  `200`s. Historical "New in v1.0.2" captions were correctly left
  unchanged (describe a past release, not this one) — caught and fixed a
  self-inflicted mistake where a blanket find/replace had wrongly bumped
  them to v1.0.3 before this deploy went out.
- **"Public Beta" removed** from the live website's status heading as
  part of this release (it had been stale since before v1.0.2 — the
  product itself never showed a beta badge in-app; only the marketing
  page's copy was out of date). Audio Duplicate Finder's "Public Beta"
  label was explicitly NOT touched (separate project, still genuinely
  beta — its own in-app About badge hasn't shipped the fix yet).

Everything below this point describes the **pre-release planning state**
(current version read "0.1.0, unpublished" at the time it was written) and
is kept only as the original research record (license options considered,
store-requirement research, cross-browser/OS compatibility findings) — not
a live checklist.

**Non-negotiable constraint (confirmed, not changed by anything below):**
the extension is fully local — no backend, no hosted processing service,
no mandatory registration, no analytics, no subscription. Confirmed by
source review: `manifest.json` requests no network-service permission
beyond optional access to the sites the user's own bookmarks point to;
`src/*.js` contains zero telemetry/analytics code paths (see the security
review in `N:\plans\melodic-crunching-ritchie.md`). Nothing in any
distribution channel discussed below requires adding a server, an account
system, tracking, or a subscription — none of the stores or channels
mandate it, and nothing here proposes it.

---

## Decisions needed from you before this workstream can proceed

These are not decided below — they're genuine choices, flagged rather than
assumed:

1. **License.** The repo currently has no `LICENSE` file. You need one
   before any public distribution (GitHub, store, or otherwise) — without
   one, default copyright law applies and technically no one else may
   legally use, copy, or modify the code, which is probably not what you
   want for a small open tool, but it's your call. Options, each with a
   one-line tradeoff:
   - **MIT** — simplest, permissive, almost no obligations on reusers;
     the de facto default for small hobby/utility projects. *Recommended
     fit for this project's scale, but not decided for you.*
   - **Apache-2.0** — similar permissiveness to MIT plus an explicit
     patent grant; more paperwork than this project likely needs.
   - **GPL-3.0** — copyleft (derivative works must also be open-sourced);
     a meaningful constraint on anyone building on this, usually a
     mismatch for a small single-purpose tool unless you specifically
     want to force that.
   - **No license / all rights reserved** — you can still post the source
     publicly for people to *read*, but no one else may legally reuse it
     without asking you directly.
2. **Which store(s) to target first.** Chrome Web Store and Edge Add-ons
   are both named below; they're independent submissions with separate
   accounts/review queues. Decide whether to do both at once, Chrome
   first, or start with GitHub-only (no store at all) while this is still
   early (v0.1.0, functional/security verification still in progress per
   the main plan doc).
3. **What goes in the public package.** The working directory currently
   also contains `tests/`, `README.md`, `CHANGELOG.md`, `MANUAL_QA.md`,
   `.gitignore`, and `.git/` alongside the files the extension itself
   needs. Recommendation below is to ship a trimmed zip for store
   submissions (not the whole repo) — confirm you agree before that
   packaging step is built.
4. **Timing.** Per the main verification plan, functional testing against
   a real loaded extension and the full security review are still
   in progress. This document assumes release prep happens *after* those
   close out, not concurrently rushing toward a store submission.

---

## 1. Cross-browser compatibility

Target browsers: Chrome, Edge, Brave, Vivaldi, Opera/Opera GX, plain
Chromium.

**Finding, verified against both the current code and 2026 sources, not
assumed:** all six are Chromium/Blink-based and share the same Manifest V3
extension platform. For an extension using only `chrome.bookmarks`,
`chrome.tabs.create`, `chrome.permissions`, `chrome.runtime.getURL`,
`fetch`, `indexedDB`, and `DOMParser` — exactly what this extension uses,
confirmed by grep against `src/*.js` and `dashboard/dashboard.js` — there
is **no documented API-level divergence** across these browsers. The
differences that *do* exist between them are specifically in native
ad-blocking architecture (Brave's Rust-based blocker, Vivaldi's and
Opera's browser-level blockers, all operating outside the extension API
entirely) — irrelevant here, since this extension does no request
blocking or interception. Source: cross-referenced browser
extension-platform reporting, 2026.

**Installation-path differences** (not API differences):
- Chrome, Edge, Brave, Vivaldi: can install an extension packaged for the
  Chrome Web Store directly, or load it unpacked via each browser's own
  `.../extensions` developer-mode page (all Chromium-based browsers keep
  this page).
- Opera: historically needs its own "Install Chrome Extensions" browser
  add-on to install Chrome-Web-Store-sourced extensions directly; loading
  *unpacked* in developer mode works the same as the others regardless.

**Practical implication:** one MV3 package should work unmodified across
all six — no per-browser code branches, build variants, or polyfills are
anticipated. This document's confidence is based on API-surface analysis
for Brave/Vivaldi/Opera/Opera GX specifically (not an exhaustive live test
across all six, which would be disproportionate for a v0.1.0 hobby-scale
tool and is not recommended as a blocking requirement) — but **Chrome and
Edge are no longer analysis-only**: both distribution options were
confirmed working live on real Edge, 2026-12-03, including a real finding
that `--load-extension` works on branded Edge (an earlier assumption to
the contrary was untested and wrong) — see `tests/EDGE_COMPATIBILITY.md`.

## 2. Target OS coverage: Windows, macOS, Linux

**Finding, verified against the current source, not assumed:** the
extension has zero native dependencies, zero OS-specific code paths, and
zero build step. Checked `manifest.json` (no `platforms` restriction, no
native-messaging host, no OS-conditional fields) and every `src/*.js` /
`dashboard/dashboard.js` file for OS-detection logic (`navigator.platform`,
filesystem paths, native messaging) — none exists. Every API used
(`chrome.bookmarks`, `fetch`, `indexedDB`, `DOMParser`, `Blob`/
`URL.createObjectURL`, `window.open`) is a standard web/extension API with
identical behavior across Windows, macOS, and Linux builds of any
Chromium-based browser.

**Conclusion:** OS compatibility is purely a function of which browser is
installed, not the OS underneath it — confirmed, not assumed. No
OS-specific testing, packaging, or code changes are anticipated. (This
project's own dev/test workflow already spans Windows and macOS — e.g.
disposable-profile testing on Windows, git on Bob's Mac — without any
OS-conditional code existing, which is consistent with this conclusion.)

## 3. Chrome Web Store requirements

- **Developer registration:** one-time **$5 USD** fee per developer
  account (not per extension, not recurring). [turbostarter.dev](https://www.turbostarter.dev/blog/chrome-web-store-developer-dashboard), [extensionradar.com](https://www.extensionradar.com/blog/chrome-web-store-developer-fee-2026)
- **Manifest:** must be Manifest V3 — already satisfied.
- **Privacy policy — required for this extension.** The `bookmarks`
  permission is explicitly flagged by Chrome Web Store's own disclosure
  checklist as requiring a privacy policy (rated "Medium" disclosure
  level, since it grants read/modify access to all bookmarks), regardless
  of whether the extension actually transmits anything externally — intent
  to collect doesn't matter, the *permission itself* triggers the
  requirement. [ultrafastutilities.com](https://ultrafastutilities.com/chrome-web-store-privacy-policy-requirements)
  You'll need: a publicly accessible privacy-policy URL entered in the
  Developer Dashboard, completed data-collection disclosure checkboxes
  (this extension should truthfully check "none" for every category —
  PII, health, financial, auth, communications, location, web history,
  user activity, website content — since it transmits nothing anywhere),
  and the "limited use" certification (no selling data, no ads, no data
  brokers — trivially true here).
- **Common rejection causes to avoid** (directly actionable from this
  project's own design): requesting unnecessary permissions (not an issue
  — only `bookmarks` + optional host permissions, both justified and
  already minimal per the security review), failing to disclose remote
  data transmission (not an issue — there is none), and privacy-policy/
  certification mismatches (avoidable by writing the policy to accurately
  state "collects nothing, transmits nothing, everything stays local").
- **Package contents:** store submissions are a zip of the extension's
  own runtime files. **Recommendation:** build a dedicated release zip
  containing only `manifest.json`, `popup.html`/`popup.js`,
  `dashboard/`, `src/`, `icons/` — explicitly excluding `tests/`,
  `README.md`, `CHANGELOG.md`, `MANUAL_QA.md`, `.gitignore`, `.git/`, and
  this file. Not a security issue (confirmed no secrets anywhere in the
  repo), just unnecessary bulk and surface in a store package. This needs
  a small packaging step (e.g. a short script or a documented manual zip
  procedure) — not built yet, pending the decision above.
- **Review process:** standard Chrome Web Store review queue; no fixed
  published SLA found, industry guides commonly cite up to roughly a
  week for first review, can be longer for permission-heavy extensions
  (this one is low-permission, which should help).

## 4. Microsoft Edge Add-ons requirements

- **Developer registration:** **no fee.** [learn.microsoft.com](https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/publish-extension) Requires a Microsoft account (MSA — an
  `@outlook.com`/`@live.com`/`@hotmail.com`-style email, or any email
  registered as an MSA) to sign in to Partner Center.
- **Manifest:** Manifest V3 required for new submissions — already
  satisfied.
- **Privacy policy — required for this extension** on the same basis as
  Chrome: the submission flow's dedicated Privacy page requires
  disclosing whether the extension accesses/collects/transmits personal
  information, and a privacy-policy URL is required whenever any
  privacy-relevant permission (bookmarks qualifies) is requested, with a
  description of what's collected/used/disclosed — for this extension,
  the accurate answer throughout is "nothing is collected or
  transmitted," which should be straightforward to state plainly.
- **Package contents:** same recommendation as Chrome — a trimmed zip,
  not the whole repo.
- **Review process:** Microsoft's own guidance describes a certification
  pass/fail step after submission; industry guides commonly cite up to
  about a week.
- **Practical note:** since Edge is Chromium-based and this is a pure MV3
  extension with no Chrome-specific manifest keys, the same package built
  for Chrome Web Store should work for Edge Add-ons with no code changes
  — only the two stores' separate metadata/privacy forms differ.

## 5. GitHub as a distribution channel

What's needed beyond what already exists:
- **LICENSE file** — see the decision above; required before this is
  meaningfully "open" in any legal sense.
- **README adequacy** — the current `README.md` is already thorough
  (architecture, permissions, known limitations, UI modes) and reads
  well for a GitHub landing page as-is; no changes recommended here
  beyond what functional verification might still add.
- **Release tagging** — once a version is considered stable enough to
  tag, a simple `git tag v0.1.0` (or whatever version is current at
  release time) plus a GitHub Release with the trimmed distribution zip
  attached is sufficient for a project this size; no need for anything
  heavier (no CI/CD pipeline, no automated release workflow) given the
  zero-build-step, vanilla-JS nature of this extension.
- **Visibility:** making the existing private-on-Bob repo public on GitHub
  is a separate, explicit action requiring its own approval — not
  proposed here, just noted as the eventual mechanism once approved.

## 6. HolisticData.com as a distribution channel

This is your own site, so no external policy research applies — just
practical needs for a simple download/install page:
- A short page linking to wherever the packaged zip/GitHub release lives,
  with the same plain-language install instructions already in
  `README.md` ("Load unpacked" steps), adapted for a non-technical visitor.
- Should state plainly (consistent with the rest of this project's
  framing) that the tool is local-only, collects nothing, and requires no
  account — this is a selling point worth stating explicitly on a public
  page, not just in the README.
- No separate review process or fee — entirely under your control, so
  this can happen on whatever timeline you choose once a package exists.

---

## 7. Donation links — policy check and implementation (2026-12-03)

**Implemented, both distribution options**: a shared `src/donation.js`
(`DONATION_LINKS = { kofi: '...', paypal: null }` +
`renderDonationFooter()`) renders a single small muted-text footer line —
"Bookmark Utility is free and open-source. If it's useful to you: Support
on Ko-fi" — in both `dashboard.html` (browser add-on) and
`portable-ui/index.html` (portable utility). No pop-up, no reminder
nagging, no tracking pixel, no payment-processing code — it is a plain
`<a target="_blank">` opened only on an explicit user click. PayPal is
wired as a `null` placeholder: adding a verified link later only means
setting that one value, no other file changes.

**Policy verified, not assumed** (web search, 2026):
- **Chrome Web Store**: a plain donation/"Support this project" link
  (Ko-fi, GitHub Sponsors, Buy Me a Coffee, etc.) is explicitly permitted
  as a monetization model for open-source/hobby tools, provided it's
  disclosed, doesn't masquerade as required payment for core
  functionality, and injects no hidden/background affiliate code — all
  true here (the link is visible, static markup, optional, and core
  scanning/duplicate-detection functionality is never gated on it).
- **Edge Add-ons**: no dedicated donation-link policy; falls under the
  general Financial Transactions policy (1.8) requiring legal compliance
  and clear disclosure if the extension collects charitable contributions
  directly — not applicable here, since the extension itself never
  collects anything; it only links out to a page the developer controls.
  No in-product currency conversion or virtual goods are involved.
- Both stores' core concern is non-disclosure or deceptive framing ("is
  Google/Microsoft the fundraiser?") — not a concern here, since the link
  text makes no such claim and simply says "Support on Ko-fi."

## 7a. Chrome Web Store release automation (built 2026-12-07)

**v0.1.1 submitted 2026-12-07, verified via API not assumed:**
- `fetchStatus` shows `publishedItemRevisionStatus` (v0.1.0, `PUBLISHED`,
  100% rollout — unchanged, still live) **and** a new
  `submittedItemRevisionStatus` (v0.1.1, `PENDING_REVIEW`, 100%). Upload
  response reported `crxVersion: "0.1.1"` and `uploadState: "SUCCEEDED"`.
  Publish response reported `state: "PENDING_REVIEW"`. All three pieces
  of evidence agree — treated as confirmed, not just a 2xx assumed to
  mean success.

**Reusable script**: `N:\scripts\cws_release.py` — `status`/`upload`/
`publish` against the Chrome Web Store API v2, parameterized by `--key
--publisher --item` (`--zip`/`--expect-version` for upload), so any
future Frog Utilities item reuses this same script with its own IDs.
Shares the service-account key and auth approach recorded in
[[project_chromium_bookmark_manager_cws_api_access_20261205]].

**Upload endpoint — use the documented one exactly** (per
https://developer.chrome.com/docs/webstore/using-api):
```
POST https://chromewebstore.googleapis.com/upload/v2/publishers/{pub}/items/{item}:upload
```
Raw zip bytes as the POST body, `Authorization: Bearer <token>` only —
**no JSON wrapping, no base64, no separate metadata call.** An earlier
attempt guessing at a JSON/base64 body against the plain (non-`/upload/`)
`:upload` path got a `400 INVALID_ARGUMENT`; a second guess (JSON+base64)
got an ambiguous empty `200` that did *not* actually create a revision —
neither was real success. Only the documented `/upload/v2/...` raw-body
endpoint actually works. The upload response's `uploadState` enum value
on success is **`"SUCCEEDED"`**, not `"SUCCESS"` — don't assume the
obvious string. `publish` itself stays on the plain `/v2/...:publish`
path (JSON body, unaffected by the upload fix).

**Known execution constraint**: the JWT signing step needs `openssl`,
which is **not present on either Windows machine** (`jaspe`/`JOW`) in
this environment. Run the script via `ssh hermes` (Bob's Mac, LibreSSL
present) against the NAS-mirrored path
`/Users/bob/mnt/claudecode/scripts/cws_release.py` — the key file and
any zip under `N:\` are reachable at the same mirrored path. Do not
attempt this from a Windows PowerShell session directly.

```
ssh hermes "/usr/bin/python3 /Users/bob/mnt/claudecode/scripts/cws_release.py status \
  --key /Users/bob/mnt/claudecode/Secrets/Infrastructure/holistic-data-publishing-696b3b2a74a5.json \
  --publisher 83b0266d-ce85-4c40-82bf-6ee3fd4e43b1 \
  --item bfahgnooieoofmmnoaeacpoflppnmcbe"
```

`upload` adds `--zip <path> --expect-version <X.Y.Z>` (fails loudly if
the reported `crxVersion` doesn't match); `publish` takes no extra
flags. Both `upload` and `publish` are real, user-visible writes against
a live store listing — require explicit authorization for the specific
submission before running either, every time, regardless of how routine
past approvals were.

**Future-release checklist (any Frog Utilities CWS item):**
1. Run `status` first — confirm no revision is already `PENDING_REVIEW`
   before uploading a new one.
2. Get explicit go-ahead for the specific version being submitted.
3. Run `upload --expect-version <X.Y.Z>` with the built+hash-verified
   release zip; confirm `uploadState: "SUCCEEDED"` and the matching
   `crxVersion` in its own response.
4. Run `publish` (only after step 3's upload is confirmed, not merely
   attempted).
5. Run `status` again and confirm a new `submittedItemRevisionStatus`
   (or updated `publishedItemRevisionStatus`) with the right version and
   state appears — record the result (version, state, date). Don't infer
   success from any single call's 2xx in isolation.

**v0.1.2 submitted 2026-12-08, verified via API not assumed:**
- Checksum/size of `dist\bookmark-utility-extension-v0.1.2.zip` confirmed
  against the approved values (62,865 bytes,
  `8B2AC2BDB222BBD5BEC115FC35997FDA70814EE333F37C6C14AEED5F960FDF0A`)
  before upload. Pre-submission `status` confirmed v0.1.1 still
  `PUBLISHED` at 100% with no existing `submittedItemRevisionStatus`.
- `upload --expect-version 0.1.2` reported `crxVersion: "0.1.2"` and
  `uploadState: "SUCCEEDED"`. `publish` reported `state: "PENDING_REVIEW"`.
  Final `fetchStatus` shows `publishedItemRevisionStatus` (v0.1.1,
  `PUBLISHED`, 100% — unchanged, still live) **and**
  `submittedItemRevisionStatus` (v0.1.2, `PENDING_REVIEW`, 100%). All
  three pieces of evidence agree.

## Summary table

| Channel | Fee | Privacy policy required? | Package | Review |
|---|---|---|---|---|
| Chrome Web Store | $5 one-time (account) | Yes — `bookmarks` permission triggers it | Trimmed zip (recommended) | ~days, varies |
| Edge Add-ons | None | Yes — same reasoning | Same trimmed zip | ~days, varies |
| GitHub | None | Not legally required, but good practice | Source + release zip | None (self-controlled) |
| HolisticData.com | None | N/A (your site) | Link to above | None (self-controlled) |

---

## References

- [Chrome Web Store Developer Dashboard: Setup Guide (2026)](https://www.turbostarter.dev/blog/chrome-web-store-developer-dashboard)
- [Chrome Web Store Developer Registration Fee 2026](https://www.extensionradar.com/blog/chrome-web-store-developer-fee-2026)
- [Chrome Web Store Privacy Policy Requirements: Full Checklist (2026)](https://ultrafastutilities.com/chrome-web-store-privacy-policy-requirements)
- [Publish a Microsoft Edge extension — Microsoft Edge Developer documentation](https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/publish-extension)
- [How to Publish an Extension to Microsoft Edge Add-ons (2026)](https://www.turbostarter.dev/blog/publish-edge-extension-microsoft-edge-add-ons)
- Cross-browser Manifest V3 / `chrome.bookmarks` compatibility across Brave, Vivaldi, Opera: aggregated 2026 browser-extension-platform reporting (Brave's Rust-based native ad blocker, Vivaldi's and Opera's browser-level blockers — all confirmed to operate outside the extension API, with no reported divergence in standard data APIs like `chrome.bookmarks`).
