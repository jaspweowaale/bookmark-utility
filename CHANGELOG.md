# Changelog

## 1.0.3 (not yet released) — Check for Updates

- Added **Check for Updates** to the About dialog (`src/about.js`, shared
  by both the extension and portable distributions) — manual click only,
  checks `jaspweowaale/bookmark-utility`'s latest GitHub release against
  the running version. No automatic/background check, no telemetry.
- Version bump only for this change — content differs from the published
  1.0.2 binaries, so it ships under a new version number rather than
  silently replacing them.

## 1.0.2 (2026-12-11) — released on GitHub, as a portable download, and
on the Chrome Web Store (PUBLISHED at 100%, confirmed same day — Google's
review completed faster than the PENDING_REVIEW state originally recorded
at submission time)

- **Stage 5C corrections** (full spec preserved at `STAGE5C_SPEC.md`),
  addressing owner feedback that the portable interface still carried
  excessive information, redundant controls, inline Analytics, and
  confusing scan instructions:
  - **Clickable statistics replace redundant filter checkboxes.**
    Bookmarks/Folders/Working/Confirmed Dead/Skipped/Unique URLs/
    Duplicate Groups/Extra Copies are each clickable (when their count is
    non-zero) and open that exact collection via the existing
    `activeGroup`/`enterUrlGroup()` mechanism — same navigation already
    used for folders and duplicate groups, not a new one. The old
    "Show Dead Links Only" / "Show Duplicates Only" simple-mode checkboxes
    and their backing `deadLinkCandidateIds()`/`duplicateCandidateIds()`
    helpers are removed entirely, as are the separate group-selection
    checkboxes — group-wide selection now goes through the existing
    "Select Entire Group" toolbar action. Verified live via CDP that
    clicking a stat or a folder never changes `selectedIds` (0 selected
    before and after) — filtering and selection stay fully independent.
  - **One context-aware Scan button, both distributions.** `#btnScan`
    (portable) / `#btnTestAll` (extension) now reads its scope from a
    single precedence chain — explicit selection, then the active folder
    (including nested subfolders), then another active group, else the
    whole collection — and relabels itself "Scan Selected" / "Scan
    Folder" / "Scan Group" / "Scan All" with a tooltip stating the exact
    count, updating immediately on any context change. Every normal scan
    now force-retests regardless of prior results (no more "Nothing to
    test — use Retest to force"); a scope with zero bookmarks shows a
    "Nothing to scan" message instead of silently doing nothing. The
    separate per-scope Retest buttons (`btnTestFolder`/`btnTestSelected` /
    `btnRetestFolder`/`btnRetestSelected`) are removed as redundant now
    that the primary button already targets the right scope; "Scan
    Untested" and "Scan Failed" remain as Advanced-only specialized tools.
  - **Analytics is a fully separate workspace, not an inline section**, in
    both distributions — its own primary-nav tab (`view-analytics` /
    existing `data-tab=analytics`), `display:none` when inactive, with
    the Overview/Domains/Geography/Categories sub-navigation unchanged.
  - Long instructional paragraphs (selection note, duplicates-step and
    export-step explanations) converted to short labels plus an
    `.info-btn`/`.info-pop` tooltip/popover, matching the pattern already
    used elsewhere in the redesign, instead of permanent on-screen prose.
  - No change to scan concurrency limits, cancellation, private-network
    exclusions, dedup logic, or any preserved toolkit capability (copy,
    backup, export, folder nav/rename/move, manual verification,
    classification, sorting, PSL, i18n, themes, deletion
    confirmations/backups). Full regression suite re-run and passing
    (144/144) after every batch of these changes.

- **Analytics sub-navigation implemented, both distributions** — the
  approved Stage 5A design's missing piece: Analytics now has Overview
  (bookmark health, duplicates, folder sizes, HTTP vs HTTPS), Domains
  (extension/registered-domain/subdomain distributions, most bookmarked
  domains), Geography (the existing map + country list), and Categories
  (website activity classification) sub-tabs, showing only the selected
  group at a time. Pure display-grouping addition — every chart's own
  `compute`/render function is unchanged, no analytics-engine changes.
- **World-map country shading fixed, both distributions** — found while
  verifying the Geography sub-tab: every country rendered the same flat
  default gray regardless of its actual bookmark count. Root cause: the
  per-country color was set via `setAttribute('fill', ...)` (an SVG
  presentation attribute), which a plain CSS class rule for the map's
  default fill silently outranks in the cascade — confirmed directly
  (computed fill equalled the CSS default even though the attribute held
  the correct computed color). Fixed by setting the color via inline
  style instead, which does win. Also newly confirmed working via a real
  synthetic click directly on a rendered country shape (not just read
  from shared code): clicking a country on the map enters its bookmark
  group exactly like clicking its list row does.
- **Full Public Suffix List coverage** — replaced the hand-maintained
  ~80-entry `MULTI_PART_SUFFIXES` set with the complete, official
  publicsuffix.org data (10,241 plain rules + 326 wildcard + 8 exception
  rules, both the ICANN and PRIVATE sections), bundled locally as
  `src/data/public-suffix-list.js` (no runtime or build-time network
  request — see `src/data/PUBLIC_SUFFIX_LIST_SOURCE.md` for source,
  license (Mozilla Public License 2.0), and processing detail) and looked
  up via the standard PSL algorithm in the new `src/publicsuffix.js`
  (exception/wildcard/longest-match handling, not just a flat list).
  `parseDomain()`'s public API shape is unchanged.
- **Clipboard copy (Copy URLs / Copy Titles+URLs) now confirmed working
  via real automated interaction** — previously thought to need manual
  verification only; a genuine synthetic mouse click (not a plain
  `.click()`) carries the user-activation `navigator.clipboard
  .writeText()` requires, same mechanism already used elsewhere for
  gesture-gated actions.
- **Portable-only fixes found verifying Stage 5B against the real Go dev
  build**: the selection row's "Export Selected as HTML/JSON" buttons were
  nested inside `.icon-toolbar`, whose forced 26×26 icon sizing clipped/
  overlapped their text — moved into their own row. The backup-selected
  confirmation message reused the extension's wording ("Recoverable from
  the Backups & Settings tab"), which doesn't exist in the portable app
  (it just downloads a JSON file) — now says so accurately.
- **Reskinned both distributions to the approved Stage 5A visual design**
  (see `design Ideas/STAGE5A_DESIGN_REQUIREMENTS.md`), with no functional
  capability removed:
  - Compact header (brand, pill-shaped Simple/Advanced toggle, Import/Export
    moved to a header dropdown, explicit light/dark theme toggle independent
    of Simple/Advanced mode — previously theme only followed the OS, now an
    explicit choice persists and overrides it), icon-based primary
    navigation, icon toolbars with tooltips replacing rows of text buttons.
  - Status filtering replaced: the old advanced-only multi-select dropdown
    and the simple-mode "dead links only" checkbox are gone, replaced by one
    5-way filter-pill row that works in both modes (Working / Confirmed Dead
    / Redirected / Other / Untested in Advanced Mode; the existing
    `src/simplelabels.js` wording in Simple Mode), with the full 8-way raw
    breakdown behind an Advanced-only "More technical filters" disclosure.
    Confirmed Dead is always rendered red, selected or not.
  - The frog scan-status bar now has three states: a full extended
    progress bar while actually scanning, a compact one-line dismissible
    summary once stopped/completed, and fully hidden (zero reserved space)
    before any scan or after dismissal — see `src/scanbar.js`. Removed the
    separate toolbar progress text that duplicated the bar's own
    tested-count during a scan (extension: `#progress` removed entirely,
    its one remaining non-scan use — a deferred-language-change notice —
    moved to a dedicated small header notice; portable: the two
    scan-duplicate calls removed, `#progress`'s many other one-off status
    messages are unchanged).
  - Sorting extended to more "meaningful data columns" — HTTP, Time (ms),
    Tested (extension only — portable has no Tested column), and Category
    are now sortable with the same small ▲/▼ arrows, alongside the
    existing Title/Folder/URL/Status/Manual check. Method and Dup? stay
    unsortable (low-cardinality flags).
  - New adjustable folder sidebar (drag handle, both modes) and adjustable
    column widths (drag handle, Advanced Mode only, `table-layout: fixed`
    scoped to that mode) — pure presentation, no persistence across loads.
  - Geography analytics block restyled to the Matomo-style split (map
    ~65% width, country list alongside it rather than stacked below);
    `renderWorldMap()`/`renderBarChart()` themselves are unchanged.
  - All color/spacing/typography is CSS-variable-based now (light + an
    explicit dark theme), replacing the old `@media (prefers-color-scheme)`-
    only approach; status badges are colored pills instead of plain text.
- Not yet decided (explicitly deferred, see design doc's open items):
  whether resized column/sidebar widths should persist across sessions,
  and whether a scan reaching 100% on its own should auto-collapse to the
  summary or pause briefly first.

- **Added a "Geographical distribution (by domain)" analytics block, both
  distributions.** Groups bookmarks by the country associated with their
  domain's country-code top-level domain (e.g. `.vn`, `.co.uk`, `.com.vn`),
  with a single "Unknown / unassigned" bucket for every generic domain
  (`.com`, `.org`, etc.), unrecognized ccTLD, or ccTLD commonly repurposed
  as a generic/brand domain (`.io`, `.me`, `.co`, and similar — excluded
  from country assignment on purpose). Each country/unknown row shows its
  bookmark count and percentage and is clickable, same group-navigation
  mechanism as every other analytics section. A visible disclosure note
  states plainly that this is domain-registration association, not a
  verified business or server location. New pure module `src/geography.js`.
- **Added the actual interactive world map, both distributions** (approved
  after presenting the dataset/licensing question — see `RELEASE_PLAN.md`'s
  Stage 4 entry for the decision record). Bundles a locally-vendored,
  processed **Natural Earth 1:50m Admin 0 Countries** dataset (public
  domain; full source, version, country-vs-map-unit evaluation, known
  data-quirk handling, and package-size accounting documented in
  `src/data/NATURAL_EARTH_SOURCE.md`) — attribute-stripped, hand-simplified
  (closed-ring-safe Douglas-Peucker, no external library), and coordinate-
  rounded down to 0.56 MB from the 3.08 MB upstream file. New
  `src/worldmap.js` renders it as native SVG (no charting/mapping library,
  no CDN, no remote tiles): zoom in/out/reset controls plus scroll-wheel
  zoom and drag-to-pan, country shading by bookmark count, every shaded
  country clickable into its group, and the existing country list (counts
  + percentages) retained directly beneath the map as the explicit
  fallback for small countries/territories a map at this size can't
  realistically be clicked on. Known Natural Earth data quirks (Taiwan's
  `"CN-TW"` ISO code; France/Norway's `"-99"` ISO code) are resolved to the
  correct country; genuinely disputed/unassigned territories render as a
  neutral, non-clickable shape rather than being force-matched.
- **Added a "Website activity classification" analytics block, both
  distributions**, plus a new "Category" column in both distributions'
  results table. Automatic classification (technology, news, shopping,
  education, entertainment, finance, travel, sports, government, social
  media, business, or unclassified) is deterministic and local-only,
  based only on the bookmark's own domain and title — primarily a
  reviewed domain list, a `.gov`/`.edu` suffix check, and a conservative
  title-keyword fallback; absent a recognizable signal a bookmark stays
  "Unclassified" rather than being guessed. A manual per-bookmark
  correction (including a free-typed, persistent custom category name)
  always overrides the automatic classification, and persists in a new
  `categoryAssignments` store (both distributions' storage layer; keyed
  by the bookmark's stable id, same rule Stage 2 established for group
  identifiers). New pure module `src/categories.js`.
- **Verified a specific cross-group selection safety scenario** (per this
  stage's explicit "hidden-selection safety" requirement): selecting
  bookmarks in one analytics-entered group, navigating to a completely
  different group without clearing selection, and selecting more there —
  the resulting "Remove Selected" confirmation dialog accurately showed
  the full combined count across both groups before any deletion, and a
  backup is still created first. No defect found; this was already
  correct given Stage 2's existing selection-is-independent-of-the-active-
  filter design, now explicitly tested and recorded.
- 133/133 unit tests (24 new: `tests/unit/geography.test.js`,
  `tests/unit/categories.test.js`, `tests/unit/worldmap.test.js`). Live
  CDP-verified in both distributions with real seeded data (varied
  ccTLDs, auto-classified and manually-recategorized bookmarks, a custom
  category, real map rendering/zoom/pan/reset/click/list-fallback), light
  and dark mode; 18 screenshots in `screenshots/stage4-geography-categories/`.

## 1.0.2 (in development — Stage 3: interactive analytics)

- **Added an Analytics view to both distributions** (a new "Analytics" tab
  in the extension; a new "5. Analytics" step in the portable app, shown
  once bookmarks are imported), covering the eight required distributions:
  domain extension, registered domain, subdomain, most-bookmarked domains,
  bookmark health, duplicates, folder size, and HTTP vs HTTPS. Every
  donut-chart segment, bar, and legend entry is independently clickable
  and opens the exact bookmark collection it represents — reusing Stage
  2's shared group-management mechanism (group header bar, Select Entire
  Group, Copy URLs/Titles+URLs, Backup Selected, Scan/Export/Delete
  Selected, combined search/status filtering) unchanged. A second "← Back
  to Analytics" control appears alongside the existing "← All Bookmarks"
  one specifically for analytics-entered groups.
- New pure, dependency-free modules: `src/domains.js` (host/domain
  parsing — IP/localhost/private-address/unsupported-scheme detection
  reuses the existing scan engine's own `isExcludedHost()`, so "what's
  safe to probe" and "what's a real domain" can never disagree; a
  documented, bounded list of common multi-part public suffixes like
  `.co.uk`/`.com.vn`, not the full Public Suffix List), `src/analytics.js`
  (the eight distributions, each producing the same shared group shape
  Stage 2 already uses, plus a `capGroups()` helper that merges a long
  tail into an "Other" bucket so a pie/donut stays legible), and
  `src/charts.js` (native SVG donut charts and CSS bar charts — no
  charting library, no CDN, nothing leaves the device). 109/109 unit
  tests (22 new, covering domain parsing and every distribution).
- Chrome Web Store/GitHub/website version renumbered from the previously
  planned `0.1.6` to `1.0.2` for this release (decision made outside this
  session) — `manifest.json` and the About dialog's version string are
  updated; `0.1.0`–`0.1.5`'s published history and every prior commit are
  unchanged.

## 1.0.2 (in development — Stage 2: interactive groups and bookmark management)

- **Made the four header statistics clickable, both distributions.**
  Bookmarks/Folders/Unique URLs/Duplicate groups in the extension (and
  Bookmarks/Unique URLs/Duplicate groups — plus the existing folder-tree
  sidebar for "Folders" — in the portable app) now open a navigable group:
  a picker list for Folders/Unique URLs/Duplicate groups, or directly for
  "Bookmarks" (clears back to everything). Entering a group shows a header
  bar with the group's name, its member count, and a "← All Bookmarks"
  control; clicking a group never modifies any bookmark. New shared,
  reusable module `src/groups.js` (`groupBy()` plus `uniqueUrlGroups()`)
  backs the Unique URLs/Duplicate groups views and is intended for future
  analytics groupings (domain/TLD, country, activity category, scan status)
  to reuse rather than reinvent.
- **Added shared group operations to both distributions' selection toolbar:**
  "Select Entire Group" (selects every member of the active group,
  independent of any further search/status filter narrowing what's
  currently visible), "Copy URLs" and "Copy Titles + URLs" (clipboard,
  operating on the current selection or, if nothing is selected, the whole
  active group), and "Backup Selected" — in the extension this reuses the
  existing `storage.createBackup()`/Backups-tab recovery infrastructure
  without removing anything; in the portable app (no live bookmark store
  to back up into) it reuses the existing hierarchy-preserving
  `exportSelected('json')` under a clearer, group-aware label. "Move
  Selected to Folder" was added to the extension only (`chrome.bookmarks`
  supports moving; the portable app's in-memory working collection has no
  equivalent live store, so this is extension-only by design, not an
  oversight). Pre-existing operations (Scan Selected, Export Selected,
  Delete Selected in the extension, the portable app's existing reversible
  Delete Selected/Undo Deletion) are unchanged and already worked
  correctly regardless of which group, if any, is active, since selection
  has always been independent of the current filter.
- New Stage 2 group-operation buttons are disabled while a scan is active
  (pre-existing Remove/Flag/Export buttons are unchanged in this respect).
  See `STAGE2_SPEC.md` for the full specification this stage implements.

## 1.0.2 (in development — Stage 1: scan visibility and usability)

- **Added a persistent frog progress bar for scans, both distributions.**
  Starting a scan now shows a horizontal progress indicator — reusing the
  existing branded frog icon, anchored to the growing edge of the fill so it
  moves continuously with the bar rather than jumping — alongside the live
  percentage, completed/total count, a breakdown of skipped/failed/timed-out
  results, an elapsed-time counter, and the URL currently being checked. In
  the browser extension, the bar lives outside the tab area so it (and its
  own Stop Scan button) stay visible and usable no matter which tab is
  active, fixing a real gap where switching away from the Results tab
  during a scan previously hid the only way to stop it. A finished scan
  stays visibly distinguished as "Completed" or, if anything was dead,
  failed, or timed out, "Completed — N issue(s) found", rather than
  disappearing immediately; a stopped scan is shown separately from both.
  Supports light/dark mode and respects `prefers-reduced-motion` (disables
  the fill's width transition). All bulk scan-starting buttons (Scan All
  Bookmarks, Scan This Folder, Scan Selected Bookmarks, Retest Failed, and
  the portable equivalents) are now disabled while a scan is active, instead
  of only being blocked after the fact with an interruptive message. No
  simulated progress — every number reflects real results as they complete.
- **Renamed several buttons for clarity, both distributions where shared.**
  "Test All" → "Scan All Bookmarks", "Test Selected Folder" → "Scan This
  Folder", "Retest Selected" → "Scan Selected Bookmarks" (this label is
  shared by the extension's and portable's own equivalent buttons),
  "Deselect All" → "Clear Selection" (matching wording the portable app
  already used for its own Clear Selection button), "Remove Selected" →
  "Delete Selected Bookmarks". No behavior changed — the distinction
  between confirmed-dead and uncertain results, deletion confirmations, and
  automatic backups are all unaffected.

## 0.1.5

- **Added Vietnamese localization, both distributions.** A new language
  selector (System default / English / Tiếng Việt) in the dashboard and
  portable UI headers switches every in-app string — tabs, buttons,
  table headers, filters, status/manual labels, confirmations, modals,
  the folder tree, About dialog and donation footer — between English
  and Vietnamese. The choice persists across restarts (extension:
  IndexedDB `settings` store; portable: the same on-disk settings file
  the backend already used) and is shared by the popup. Defaults to the
  system/browser locale on first use. Switching language while a scan is
  running or a row is mid-edit is deferred until that action finishes,
  rather than interrupting it or losing state. Extension metadata (name/
  description shown in `chrome://extensions`) is localized separately via
  `_locales/en` and `_locales/vi`, following the browser's own locale as
  Chrome's extension system requires. Sorting uses locale-aware
  comparison (`Intl.Collator`) and dates use locale-aware formatting;
  internal status codes, IDs, URLs, folder/file names, HTTP methods and
  raw technical error text are never translated. No new permissions, no
  network calls, no telemetry. Vietnamese strings are a source-informed
  draft, not yet independently native-reviewed.

## 0.1.4

- **Improved sortable column indicators, both distributions.** Every
  sortable heading (Title, Folder, URL, Status, Manual check) now shows
  small, permanently-visible stacked ▲▼ arrows instead of swapping a
  single arrow in and out. Inactive columns show both arrows muted grey;
  the active column highlights only the arrow matching its current
  direction. Arrows are static markup, so header width and position never
  shift between states. Sort state is now also exposed via `aria-sort`
  on each header (`none`/`ascending`/`descending`) for assistive
  technology. Sorting behaviour, column names and all other functionality
  are unchanged.

## 0.1.3

- **Extended click-to-sort to every data column, both distributions.**
  Title, Folder, URL, Status and Manual check headers are now all
  clickable, same toggle behaviour already shipped for Status in 0.1.2
  (first click A→Z, second click Z→A, keeps toggling, arrow indicator
  shows the active column and direction; switching to a different header
  starts it at A→Z). All sorting is case-insensitive text sorting on the
  displayed cell text, and remains a display-only reorder — filters,
  selections, manual overrides, folder hierarchy and export ordering are
  all unaffected. Action-only columns (checkbox, Retest, Edit, and the
  advanced-only HTTP/Method/Time/Tested/Dup? columns) are unchanged.

## 0.1.2

- **Added Status column click-to-sort, both distributions.** Clicking the
  Status column heading sorts all rows alphabetically by displayed status
  text: first click A→Z, second click Z→A, subsequent clicks keep
  toggling direction. A small arrow next to the heading shows the active
  direction. All other sorting, filters, scan results, manual checks,
  selections, exclusions and export ordering are unaffected.
- **Added folder branch management, both distributions.** The existing
  folder tree now supports selecting an individual folder branch,
  renaming it (working copy only — the original browser bookmarks are
  never modified), and exporting just that selected branch as standard
  bookmark HTML, including the folder itself, all nested folders and
  bookmarks, and excluding everything outside the branch. Uses stable
  folder identifiers (id/parentId), not folder names, so identically
  named folders in different locations are never confused with each
  other. Full export, cleaned export, manual exclusions, duplicate
  handling and review safeguards are unaffected.
- **Added native automatic light/dark mode, both distributions.** New
  `prefers-color-scheme` CSS follows the system or browser's own
  light/dark preference — not a forced color inversion — covering
  backgrounds, tables, panels, dialogs, inputs, dropdowns, buttons,
  status badges and the folder tree, in Simple, Advanced and Duplicates
  views alike. Existing light-mode appearance and functionality are
  unchanged.
- **Fixed a rename-folder-row visibility defect** found while verifying
  the above: `.rename-folder-row { display: flex }` and the HTML
  `hidden` attribute are equal CSS specificity, and an author stylesheet
  always wins a tie against the browser's own `[hidden] { display: none }`
  rule — so the rename row stayed visible even when JS had set
  `hidden = true`. Fixed with a more specific
  `.rename-folder-row[hidden] { display: none; }` rule in both
  stylesheets; verified hidden-by-default, shown on request, and hidden
  again after Save or Cancel, in both light and dark mode.

## 0.1.1

- **Fixed Stop Scan, which could appear to do nothing.** Two real bugs,
  reproduced against a mocked probe under real execution (not just code
  reading): nothing ever re-checked whether stop had been requested once
  every in-flight slot was genuinely hung (a scan could sit for its full
  timeout after clicking Stop), and nothing ever aborted the actual
  in-flight request. Fixed in the shared `src/linktest.js`: one
  `AbortController` per scan run, a 150ms poll catches the
  all-slots-hung case, and the abort signal now threads through to both
  probes (portable's `goHttpProbe`/`apiCall` had no abort wiring at all
  before this). Results that resolve after stop was requested are
  discarded, never recorded as a false failure; genuinely-completed
  results from before the stop are unaffected. Two new permanent
  regression tests.
- **Fixed folder navigation showing a fake top-level "(untitled
  folder)"** wrapping "Bookmarks bar"/"Other bookmarks" — the browser's
  own invisible root bookmark node (empty title, empty path) was being
  rendered as if it were a real folder. Fixed in the shared
  `src/foldertree.js` by skipping only the one node matching both an
  empty title and an empty path; genuine unnamed folders anywhere else
  always have a non-empty path, so nothing else is affected. Clicking a
  folder's name now selects *and* expands it; the arrow toggles
  expansion independently, without changing selection, and its clickable
  area was enlarged (16px → 24px).
- **Added bookmark editing**, both distributions, both UI modes: a new
  "Edit" column with inline Title/URL fields and Save/Cancel. Preserves
  identity (id) and folder location; the extension calls
  `chrome.bookmarks.update()` (new `bk.updateBookmark()`), the portable
  utility updates its working collection. A real correctness risk was
  found and fixed before shipping: the portable utility's working/
  original trees share object references, so editing in place would
  have silently corrupted "Export Original (All)" — fixed by replacing
  the array slot with a new object instead, matching the existing
  delete/undo pattern. Scan status resets automatically when the URL
  changes (results are keyed by URL); nothing here auto-retests or
  normalizes the URL.

- **Fixed real gap in shared `isExcludedHost()` (both distributions)**:
  neither side excluded `100.64.0.0/10` (RFC 6598 CGNAT, also commonly
  used by Tailscale-style overlay networks — this project's own
  infrastructure uses an address in this exact range). Added to both
  `src/linktest.js` and `main.go`'s `isExcludedIP()`.
- **Fixed a false positive in `src/linktest.js`'s `isExcludedHost()`**:
  any IPv6 address, public or private, was being misclassified as an
  excluded "bare hostname" (no dots) and skipped — a legitimate public
  IPv6-only bookmark would never have been scanned. Added proper
  bracketed-IPv6 handling (loopback, link-local, unique-local, IPv4-mapped)
  so only genuinely private/internal IPv6 addresses are excluded now.
  Go's side was already correct here via `net.IP`'s own helpers.
- **Verified, not changed**: redirect-to-private-address detection for the
  browser extension's `fetch()`-based probe remains architecturally
  impossible to add — confirmed via the Fetch spec that `redirect:'manual'`
  never exposes a Location header to script, in any context, by design.
  The portable utility's Go backend already closes this gap via
  `safeDialContext`/`probeCheckRedirect` (DNS-resolution-level, not just
  text-based). This asymmetry is pre-existing, disclosed, and unfixable
  via JS — not a regression.
- **Verified, already correct, no change needed**: the app already opens
  idle in both distributions (no auto-scan on load — scanning only runs
  from an explicit button click), and bookmark folder paths were already
  shown everywhere results are displayed (Results table, Duplicates tab,
  review workspace) in both distributions.
- Confirmed-dead rows (`not-found`/`gone`, GET-confirmed) now get a
  `row-dead` class highlighting the **entire row** in red, not just the
  status cell, in both distributions — reuses the existing shared
  `linktest.isConfirmedBroken()` check, no new logic.
- Fixed `package-release.ps1`: it previously wiped the entire `dist/`
  folder on every rebuild via a blanket `Remove-Item`, silently destroying
  anything placed there outside its own output (found: this had already
  deleted a `dist/store-assets/` folder of generated screenshots once).
  Now removes only its own prior `extension-v*`/`portable-v*` directories
  and zips.
- **New: collapsible folder tree, both distributions.** New shared
  `src/foldertree.js` (collapsed by default, individual expand/collapse,
  Expand All/Collapse All). The extension's existing flat indented list is
  replaced by this; the portable utility had no folder navigation at all
  before this and gains it fresh, wired into its existing search/filter
  pipeline.
- **Bookmark URLs are now real clickable links** (`http`/`https` only —
  see the new shared `linktest.isSafeClickableUrl()`), both distributions.
  Previously plain text. Opens in a new tab; nothing intercepts the click,
  so normal browser behaviour (right-click, copy link, middle-click) all
  work unmodified.
- **Fixed: Advanced mode showed bare "skipped" with no reason**, both
  distributions — a skipped result carries `skipReason`/`skipDetail`, not
  `errorMessage`, so the existing diagnostic-detail branch never caught
  it. Now reuses `simpleStatus()`'s explain text in Advanced mode too,
  rather than re-deciding the wording a second time.
- **Extension: selection, manual verification, and removal are now
  available in Simple mode** (previously Advanced-only, matching the
  portable utility's already-shipped selection-and-action workflow).
  `removeEntries()`'s former hard `if (uiMode === 'simple') return`
  backstop is removed — explicit confirmation + an automatic backup
  before every removal (both unconditional, unchanged) are the safety
  guarantee now, not a blanket mode block. Added "Select All Visible",
  "Select Confirmed Dead", "Deselect All" buttons and a selected-count
  display; un-gated the per-row checkbox and manual-verification columns;
  un-gated the Backups & Settings tab so Simple-mode users can reach
  recovery for anything they remove. Auto-remove-after-test remains
  Advanced-only and forced off in Simple mode — unchanged, since it is
  the one removal path with no per-action confirmation.
- Added a per-row Retest button to the extension's results table,
  matching the portable utility's existing one — reuses `testEntries()`
  unchanged.
- **Retesting is now available in Simple mode, both distributions**:
  per-row Retest column un-gated (was Advanced-only in both); "Retest
  Selected" un-gated/added (extension: renamed the existing
  `btnTestSelected`, already force-retested, for clarity; portable: new
  button, didn't exist before); "Retest This Folder" fixed/added
  (extension's existing `btnTestFolder` silently skipped already-tested
  URLs — now passes `forceRetest: true`; portable had no per-folder test
  at all before this, now has a dedicated button next to the folder tree).
- Portable's Manual-verification column was still Advanced-only (missed
  in the first Simple-mode pass, which only covered the extension) — now
  un-gated to match.

## Unreleased (continued, 2026-12-04 end-of-day closeout — verification only, no code changes)

Full detail: `HANDOVER_20261204.md`. Verified git HEAD `1bb3b3d`, working
tree clean. **Correction to the previously-reported exe hash**: `856b9945...`
does not reproduce on rebuild; investigated via a clean `git worktree`
checkout and a byte-for-byte diff against the live working tree --
confirmed identical modulo line endings only (CRLF in a clean checkout vs.
LF in the live, in-place-edited working tree; `go:embed` reads literal
disk bytes, so this alone explains the hash difference with zero actual
content/logic drift). **Current, reproducible hash going forward:
`670A20FFB81337194C3556AB84D22AF4D554246BF4120FD8DF6EEBE6F6A1651D`**.
Swept today's disposable test artifacts (CfT profiles, empty
`bookmark-utility-data/`); confirmed the user's real Brave profile/
bookmarks were never touched. No test suites rerun (no discrepancy found
that warranted it) and no code changed in this pass.

## Unreleased (continued, 2026-12-04 twelfth pass — pre-scan network-safety remediation)

Targeted remediation of specific gaps identified in a dedicated read-only
safety review, before the real bookmark collection is scanned. Not a
general security redesign -- four required corrections plus matching UI
changes.

- **Embedded URL credentials** (`src/linktest.js`): a bookmark with a
  `user:pass@host` URL is now skipped before any request is made --
  `skipReason: 'embedded-credentials'`. The username/password are never
  read into the result, never transmitted, never logged beyond this one
  boolean fact. The bookmark entry itself is completely untouched (same
  as every other skip reason).
- **DNS resolution / dial-level safety, the deep fix** (`main.go`): a
  plain `http.Transport` resolves DNS as an invisible step of dialing,
  *after* any hostname-TEXT check (`isExcludedHost` on the original URL,
  `probeCheckRedirect` on a redirect target) has already passed -- so a
  public-looking hostname that actually resolves to a private/internal
  address was never caught by either. New `safeDialContext`, installed as
  `sharedTransport.DialContext`, resolves the hostname itself, checks
  **every** returned address against the same exclusion policy, and only
  if all pass, connects directly to a validated IP (never re-resolving
  the hostname again) -- closing the DNS-rebinding / time-of-check-to-
  time-of-use gap a plain Transport has no defense against. TLS
  certificate/hostname verification is unaffected (Go derives the TLS
  ServerName from the request's own URL/Host, not from whatever address
  DialContext dials). Because this sits on the Transport itself, it is
  one enforcement point covering the initial request, the HEAD->GET
  retry, and every redirect hop alike -- not three separate patches.
  `isExcludedIP` extracted so `isExcludedHost` and `safeDialContext` share
  one rule instead of two copies that could drift.
- **Sensitive-URL heuristic** (`src/linktest.js`): new
  `sensitiveUrlReason()` recognizes common password-reset/magic-login/
  email-verification/single-use-link path keywords and a narrow set of
  one-time-token query **parameter names** (never values -- the actual
  secret always lives in the value, which this never reads or logs).
  Conservative by design: prefers under-matching (letting a URL through
  to a real scan) over false confidence either way, and deliberately
  excludes ambiguous generic names like a bare `token` that ordinary
  tracking/pagination links also commonly use. Explicitly a heuristic,
  documented as such everywhere it's surfaced -- it cannot identify every
  sensitive URL. Matched bookmarks are skipped (`skipReason: 'sensitive-url'`),
  never modified.
- **Proxy handling** (`main.go`): `sharedTransport.Proxy` was unset
  (Go's zero-value default = no proxy), silently bypassing any configured
  HTTP/HTTPS/SOCKS-via-HTTP proxy regardless of system settings. Now set
  to `http.ProxyFromEnvironment` (respects `HTTP_PROXY`/`HTTPS_PROXY`/
  `NO_PROXY`). Explicitly disclosed, not silently accepted: this does NOT
  read Windows' system-level proxy settings (WinINET/WinHTTP/PAC) -- only
  environment variables, since Go's standard library has no built-in
  support for the former and that scope increase wasn't warranted here.
  No new in-app configuration control was added (deliberately -- keeps
  Simple Mode simple; set the env vars before launching if needed).
  **Does not undermine the private-address protection**: when a proxy is
  configured for a given host, `safeDialContext` defers to it entirely
  rather than resolving/validating anything itself -- a corporate/LAN
  proxy is commonly and legitimately on a private address, and refusing
  to dial it would silently break the exact configuration this change is
  meant to respect. The hostname-text checks on the original URL still
  apply regardless of proxy configuration.
- **UI**: new "Skipped" counter (distinct from Working/Dead) in both
  modes' stat row. `simplelabels.js`'s `simpleStatus()` now gives each
  skip reason its own accurate explanation instead of always showing the
  "local network address" text regardless of why a bookmark was actually
  skipped (a real, pre-existing defect this pass also fixed in passing --
  `unsupported-scheme` skips, for example, were previously mislabeled).
  Skipped bookmarks were already structurally excluded from the "Select
  confirmed dead links" bulk action (`isConfirmedBroken()` never matches
  `classification: 'skipped'`) -- re-verified live, not just assumed. No
  new configuration controls added anywhere.
- **Go tests**: 5 new (`TestSafeDialContext_*`), using a swappable
  `lookupIPAddr` (no real DNS) and a swappable `proxyFunc` (avoids
  `http.ProxyFromEnvironment`'s internal env-var caching, which would
  otherwise make a proxy-config test order-dependent and flaky) -- proves
  refusal on a private resolved address (including when only ONE of
  several resolved addresses is private), proves a public resolved
  address is NOT blocked (reaches a real dial attempt against TEST-NET-3,
  RFC 5737, which cannot have a real listener), and proves the proxy
  carve-out actually defers rather than refusing. 15/15 Go tests pass.
- **JS tests**: 8 new, including a direct test that the actual secret
  VALUE never appears anywhere in a skip reason (only the parameter
  NAME), and that an ordinary bookmark with a generic `token` or no
  sensitive markers at all is correctly left alone. 56/56 JS unit tests
  pass (was 48).
- **Live end-to-end verification**, real rebuilt exe, synthetic-only
  fixture (ordinary public URL + credentialed URL + password-reset URL +
  magic-token URL + private-address URL, never the real collection):
  counters correctly show 1 working / 4 skipped; each skip reason's
  explain text is accurate and distinct; the ordinary public URL was
  still actually scanned (confirms the new checks don't over-block); the
  bulk dead-link action selects none of the four skipped entries.
  Regression: hierarchy suite 23/23, selection-and-action suite 34/34,
  unaffected.
- **Remaining, disclosed, not fixed in this pass** (per explicit scope --
  targeted remediation, not a general redesign): HEAD requests are still
  not guaranteed side-effect-free against a poorly-built endpoint (reduced
  by HEAD-first, not eliminated -- inherent to any automated link
  checker); a proxy's own connection to the real target, once deferred
  to, is outside this tool's visibility; Windows system-level proxy
  settings (WinINET/WinHTTP/PAC) are not read, only environment
  variables.
- Rebuilt the portable release exe. New SHA-256
  `856B9945827B05F08B08CC28D94F068FC81E8C2EB6983C6C034819CD1133D314`,
  7,656,448 bytes.

## Unreleased (continued, 2026-12-04 eleventh pass — real defect found during hands-on testing: backend self-terminating under normal use)

- **Real defect found and fixed**: hands-on testing hit "nothing happens"
  when importing a file -- the portable backend process had already self-
  terminated. Its own log showed `no heartbeat for ~17s, shutting down`,
  consistently, at almost exactly the same elapsed time across repeated
  launches -- too consistent to be "the user walked away," and consistent
  instead with the heartbeat never succeeding at all. Root cause: the
  watchdog's 15-second timeout (`main.go`) is tighter than normal human-
  paced use tolerates -- switching focus away from the browser tab (e.g.
  to read instructions elsewhere) backgrounds it, and Chrome throttles a
  backgrounded page's `setInterval` (the heartbeat's own mechanism),
  starving the watchdog under completely ordinary use, not just a
  genuinely abandoned tab.
- **Fix**: `heartbeatTimeout` raised from 15s to 120s (`main.go`) -- still
  eventually cleans up a truly abandoned process, now tolerant of normal
  backgrounding. Live-verified directly: started the backend with zero
  browser connection at all (so zero heartbeats ever sent, the worst
  case), confirmed it was still running after 20s (previously
  self-terminated by ~17s in this exact scenario).
- **Also fixed, a second plausible contributing cause**: `serveIndex` now
  sends `Cache-Control: no-store`. Every process restart mints a fresh
  per-launch session token embedded directly in the served page; without
  this header, a cached copy of an old response would carry a now-wrong
  token, failing every `/api/` call including the heartbeat with a silent
  401 (the frontend's heartbeat call already swallows its own errors by
  design, so this would look identical to "nothing happening").
- **Also hardened**: `handleImportFile()` (`portable-ui/app.js`) previously
  let a failed backend call during import (e.g. the backend already gone)
  fail as a silent, uncaught promise rejection -- the page would look like
  it simply ignored the file selection, with no indication anything went
  wrong. Now caught and surfaced in the existing `#importSummary` text
  with a plain-language explanation and the obvious next step (relaunch
  and retry in the new tab).
- Regression: Go test suite clean (fresh run, not cached); JS unit suite
  48/48; re-ran both the selection-and-action workflow suite (34/34) and
  the hierarchy-preservation suite (23/23) against the rebuilt exe --
  unaffected, as expected (no selection/export/hierarchy logic touched).
- Rebuilt the portable release exe. New SHA-256
  `A673FF69C7BEA8CA8B42A4F2CC89CA8A724A49A2D0A2921EEAD23124EBDC1777`,
  7,641,088 bytes.

## Unreleased (continued, 2026-12-04 tenth pass — selection-and-action workflow, replacing the exclusion/approval model)

- **Changed the fundamental meaning of the results-table checkbox**: it was
  "exclude from the cleaned export" (an implicit, single fixed action);
  it is now a neutral "select" state with no built-in effect by itself.
  Actions (export the selection, delete it from the working collection,
  clear it) are chosen explicitly from a new sticky action bar above the
  table. This **replaces** the previous exclusion/approval model rather
  than adding a second one alongside it, per the explicit instruction to
  avoid parallel, conflicting selection systems.
- **Retired entirely**: `exclusionOverrideById`, `dupExcludeIds`,
  `exportExcludeBroken`, `simpleDupExclude`, `explicitDupGroupUrls`,
  `exclusionsApproved`/the "I have reviewed..." checkbox, `isExcluded()`,
  `invalidateApproval()`. Replaced by one flat `selectedIds: Set<id>` --
  no precedence bookkeeping needed, since every control (a per-row click,
  the header "select all visible", a bulk dead-link/duplicate checkbox, or
  the duplicate-group picker's Apply) now just adds/removes ids from the
  same set directly, like a conventional multi-select list. Whichever
  control was touched last wins, by construction.
- **New data model**: `originalImportedTree` (pristine snapshot from
  import, never mutated again) vs. `workingTree` (the mutable "working
  collection"). This split exists specifically so "Export Original (All)"
  and "Export Working Collection" can both stay available and genuinely
  different after a deletion -- previously there was only one `importedTree`,
  which this pass would otherwise have had to choose between leaving
  immutable (losing the ability to export a "cleaned" state) or mutable
  (losing the "complete original" guarantee).
- **New action bar** (`#actionBar`, `position: sticky; top: 0`, so it stays
  reachable while scrolling a long results table): live "N selected" count,
  Export Selected as HTML/JSON (selected bookmarks **plus** every ancestor
  folder needed to reconstruct their hierarchy -- computed fresh each time
  via a parentId walk, not reusing a stale set), Delete Selected (danger-
  styled, disabled with nothing selected), Clear Selection, and Undo
  Deletion (hidden unless there's a deletion to undo).
- **Delete Selected**: `window.confirm()` gate, then removes the selected
  bookmarks from `workingTree` only -- `originalImportedTree` is never
  touched, and there is no live-browser bookmarks API involved anywhere in
  the portable utility. Folders are never selectable from the results
  table and are therefore never deleted by this action, satisfying "don't
  auto-remove folders" even under real deletion (not just the previous
  pass's export-time filtering).
- **Undo** (single-level, not a full stack): each deletion records every
  removed bookmark's exact prior index in `workingTree` (ascending);
  splicing them back in ascending order reproduces the original array
  exactly, restoring each one's original folder (`parentId`, untouched on
  the stored entry) and sibling position. Cleared by a successful undo or
  replaced by the next deletion.
- **Bulk "Select confirmed dead links"/"Select extra duplicate copies"
  checkboxes** (renamed from "Exclude..."): now direct stamps over their
  own candidate set, computed fresh each render -- checking adds every
  current candidate to `selectedIds`, unchecking removes them, with no
  memory of "is this bulk rule still active". A manual per-row click made
  afterward is never fought or silently reverted by a stale bulk-rule
  state, because there is no such state anymore.
- **Step 4 ("Export") simplified**: no more approval checkbox gate --
  Export Working Collection and Export Original (All) are both
  unconditionally available, like Export All already was. The commitment
  moment is now Delete Selected's own confirmation dialog, not a separate
  tick-box before a later export click. The old "Original/Excluded/To
  export" review summary is replaced by a "collection status" summary:
  Original bookmarks / In working collection / Deleted this session.
- Row highlight color changed from red/pink to neutral blue
  (`row-selected`, was `row-excluded`) -- selecting a bookmark no longer
  implies it will be removed.
- **Explicitly out of scope, confirmed not touched**: `src/*.js` (shared
  engine), the browser extension, and live browser bookmark deletion of
  any kind -- this portable utility has no live browser profile to delete
  from in the first place.
- Live-verified end-to-end (real rebuilt exe, Chrome for Testing headless,
  `sample-bookmarks.html`): individual select/deselect with action-bar
  state; select-all-visible and Clear Selection; a filter-scoped select-all
  correctly counting a hidden prior selection in the total; both bulk
  stamp checkboxes; Export Selected producing exactly the selected
  bookmarks plus their one needed ancestor folder (and no unrelated
  folder); Delete Selected actually shrinking the working collection while
  Export Original (All) kept returning all 4 original entries regardless;
  Undo restoring both deleted bookmarks to their exact original folder
  (verified by re-parsing the real exported file with the app's own
  parser, not asserting on in-memory state); original input file hash
  unchanged throughout -- 34/34 checks passed.
- **Hierarchy correction re-verified against the new delete-based flow**
  (`tests/fixtures/hierarchy-fixture.html`, 23/23 checks): select-then-
  delete (not select-then-export-cleaned, which no longer exists) still
  keeps both identically-named "Archive" folders distinct, still doesn't
  auto-remove a folder emptied by deletion, and the originally-empty
  folder still survives.
- Regression: Go test suite clean (unaffected, no `.go` file changed); JS
  unit suite 48/48 (unaffected, no `src/*.js` file changed this pass).
- Rebuilt the portable release exe. New SHA-256
  `03BC2E8D9F1CDA8287DDBDBF0B91511E7D115F2A0917A400EAD5A1BED36A2B26`,
  7,640,064 bytes.
- Screenshot: `screenshots/simple_mode_selection_action_bar_20261204.png`.

## Unreleased (continued, 2026-12-04 ninth pass — individual bookmark selection in Simple Mode's results table)

- **Fixed**: users could not individually select/unselect a bookmark for
  exclusion directly from the scan results table without switching to
  Advanced Mode — the only per-row exclude control was a last-column,
  `advanced-only` checkbox.
- **Relocated, not duplicated**: the exclude checkbox moved to the first
  column, visible in both modes, reusing the exact same
  `exclusionOverrideById` map and `isExcluded()` precedence Advanced Mode's
  per-row control always used. The old last-column `advanced-only` copy was
  removed — one selection mechanism, not two, per the explicit "no
  separate or conflicting selection systems" requirement.
- New header "select/deselect all visible" checkbox (`#selectAllVisible`):
  checked/indeterminate/unchecked reflects only the currently-filtered
  rows. Checking it sets an explicit exclude for every visible row;
  unchecking it sets an explicit *keep* for every visible row (not merely
  clearing the decision) — chosen so the header checkbox's own resulting
  state always matches what every visible row's own checkbox shows
  immediately afterward, the literal "select/deselect all" contract.
  Never reads or writes a hidden (filtered-out) row's selection; hidden
  rows keep whatever they already had and still count in the review
  totals (`renderExclusionReview()` was never filter-scoped to begin
  with).
- New "Clear Selections" button (`#btnClearSelections`): a full reset of
  every explicit per-row decision, visible or not, reverting every
  bookmark to whatever the automatic bulk rules (dead-link checkbox,
  duplicate bulk checkbox) alone would decide. **Deliberately distinct**
  from "deselect all visible" above — unchecking the header checkbox
  forces every visible row to an explicit keep (even one a bulk rule would
  otherwise exclude), while Clear Selections removes the override entirely
  and lets the bulk rule re-apply. Verified live that these produce
  different results given an active bulk rule.
- Each excluded row gets a `row-excluded` CSS class (`#fdf2f2` background)
  so an exclusion is visually obvious at a glance, independent of the
  status-badge color already in that row.
- Added one explanatory sentence above the table naming the checkbox
  column's purpose plainly ("exclude it from the cleaned export... never
  deletes it from your imported file").
- **Explicitly not changed**: `exclusionOverrideById`/`isExcluded()`
  themselves, `dupExcludeIds`, `exportExcludeBroken`, the Advanced-mode
  duplicate keep-picker, or anything in `src/*.js` — this is a UI
  relocation/exposure change, not a rearchitecture of the cleaning engine.
  Explicit individual overrides already took precedence over bulk rules
  before this pass; unchanged, now just directly exercisable from Simple
  Mode too.
- Live-verified end-to-end (real rebuilt exe, Chrome for Testing headless,
  `sample-bookmarks.html`): individual select/deselect with correct visual
  class and review counts; select-all/deselect-all with no filter active;
  filter-scoped select-all leaving every hidden row untouched, confirmed
  both directions (a previously-excluded hidden row stays excluded, a
  previously-kept hidden row stays kept); the header checkbox's own
  indeterminate state recalculating correctly as the active filter
  changes; Clear Selections vs. deselect-all-visible producing genuinely
  different results against an active bulk rule; an individual override
  beating the bulk dead-link rule; selections surviving a mode switch and
  a real per-row retest (rescan); and real downloaded cleaned-HTML content
  matching an exclusion set built entirely from individual checkboxes (no
  bulk checkbox involved) — 44/44 checks passed.
- **Hierarchy correction re-verified intact** (`tests/fixtures/hierarchy-fixture.html`,
  22/22 checks, including the two identically-named "Archive" folders
  staying distinct and an emptied folder not being auto-removed) — this
  pass only moved where the checkbox lives in the DOM, not the shared
  import/export engine, but re-ran the full suite rather than assuming so.
- Regression: Go test suite clean (unaffected, no `.go` file changed); JS
  unit suite 48/48 (unaffected, no `src/*.js` file changed this pass).
- Rebuilt the portable release exe. New SHA-256
  `135EF1DFAFA5908B82DED58EF8CAD8C35F9DFBDA4C0D006EA290089F0A3D63F6`,
  7,638,528 bytes.
- Screenshot: `screenshots/simple_mode_individual_selection_20261204.png`.

## Unreleased (continued, 2026-12-04 eighth pass — portable folder-hierarchy preservation, release-blocking data-integrity fix)

- **Root cause**: the portable utility never actually preserved folder
  structure on export, contradicting prior documentation (corrected
  separately, see `FUNCTIONAL_VERIFICATION_MATRIX.md` and
  `PORTABLE_CLEANING_WORKFLOW_ASSESSMENT_20261204.md`). Two layered
  defects, both in `src/importexport.js`'s shared engine:
  1. `buildNested()` reconstructed folders by matching
     `path.concat([title]).join(...)` — i.e. by **name**, not by any
     stable identity. Two folders sharing a name and parent would
     silently collide onto one synthetic node.
  2. `parseNetscapeHtml()`/`parseJsonBackup()` never emitted a folder as
     its own entry at all — `portable-ui/app.js`'s `handleImportFile()`
     then additionally filtered out anything without a `url`
     (`items.filter((it) => it.url)`), so even if (1) were fixed, there
     was no folder entry left to reconstruct from. Every bookmark
     silently reattached to the export's root regardless of its original
     folder, and an empty folder disappeared entirely.
- **Fix**: every parsed entry (folder or bookmark, both HTML and JSON
  import paths) now carries a stable `id` and a `parentId` reference,
  assigned at parse time. `buildNested()` reconstructs by walking
  `id`/`parentId`, never by name or path string — two folders with the
  identical name, anywhere, including as direct siblings, now get
  genuinely distinct nodes. A folder with zero children still gets its
  own entry (pushed before its `<DL>` is even inspected), so it survives
  re-export instead of silently vanishing for having nothing inside it.
- `portable-ui/app.js`: `handleImportFile()` now keeps the complete parsed
  list (`importedTree`, folders + bookmarks) solely for export, deriving
  the existing `bookmarkEntries` (bookmark-only, used by scan/clean/
  duplicate UI, unchanged in every other respect) by filtering it --
  the same `flatEntries`/`bookmarkEntries` split the browser extension's
  `dashboard.js` already uses. `exportAllEntries()`/`exportCleaned()` now
  export `importedTree` (folders always kept, `isFolder || !isExcluded(e)`
  for the cleaned path) instead of the bookmark-only array -- mirrors
  `dashboard.js`'s own `getExportEntries()` pattern
  (`if (e.isFolder) return true;`) exactly, without touching any
  extension file.
- JSON schema bumped to `formatVersion: '0.2.0'`: items now carry
  `id`/`parentId`/`isFolder`, so JSON round-trips hierarchy exactly like
  HTML (previously JSON had no folder concept at all). Not backward-read
  with pre-0.2.0 files -- this tool has never been published and has no
  export in the wild (`RELEASE_PLAN.md`), so there is no legacy file to
  stay compatible with, and a best-effort reinterpretation of the old
  flat-`path` shape would reintroduce the exact name-based ambiguity this
  fix removes. Decision made without explicit guidance; flagged here.
- Also fixed in the same pass, directly relevant to "preserve supported
  metadata": `ADD_DATE` (dateAdded) on bookmarks was never actually read
  back in on HTML import (`parseNetscapeHtml` only captured
  title/url/path/isFolder) despite `generateNetscapeHtml` writing it out
  on export -- every HTML-imported-then-reexported bookmark silently lost
  its original `ADD_DATE`. JSON had the identical gap
  (`parseJsonBackup` never mapped `dateAdded` back out). Both fixed;
  folders now also carry and round-trip their own `ADD_DATE`
  (`<H3 ADD_DATE="...">`), which the format supports but this engine never
  captured before.
- **Investigated and deliberately left alone**: the browser extension's
  `dashboard.js` already carries real `chrome.bookmarks` ids/parentIds on
  every entry (`src/bookmarks.js`'s `flatten()`), so it is not exposed to
  defect (2) above. It **was** exposed to defect (1) --
  `getExportEntries()` passes entries including folders to the same
  `generateNetscapeHtml()`/`buildNested()`, which used to match folders by
  name. The shared-engine fix (id/parentId-based) corrects this for the
  extension too, with no extension file touched. One cosmetic,
  deliberately-not-fixed side effect: the extension's JSON import
  (`handleImportFile`, `dashboard.js`) feeds parsed items straight into a
  flat "review workspace" preview list that only ever expected bookmarks;
  importing an HTML file with folders via the extension will now also
  list folder pseudo-items there (as `Title — null`, since folders carry
  no URL) alongside the bookmarks, which did not happen before this fix.
  Not corrected here because doing so requires editing `dashboard.js`,
  which was explicitly out of scope unless the same defect was
  demonstrated there -- it wasn't, for this specific preview list, which
  never claimed to show hierarchy at all. Flagged for a separate decision.
- **Unsupported metadata, reported rather than silently discarded**: the
  Netscape bookmark format can carry an `ICON` attribute (base64 favicon
  data) and a `LAST_MODIFIED` attribute; this engine has never captured
  either, before or after this fix -- there is no tag/note/favicon field
  anywhere in this tool's data model. Out of scope for this pass (a much
  larger change, not requested); noted here rather than left
  undocumented.
- New tests: `tests/unit/importexport.test.js` rewritten for the
  id/parentId contract (48 tests total, was 41) -- an independent
  tree-comparison helper (deliberately not reusing `buildNested()` itself,
  to avoid a test that could never catch a bug in the function it's
  testing), identically-named sibling folders, empty folders, 3-level
  nesting, root-level bookmarks/folders, folder `dateAdded`, duplicate
  URLs in separate folders, and full-tree HTML+JSON round-trip
  comparisons. New fixture `tests/fixtures/hierarchy-fixture.html` (two
  sibling "Archive" folders, an empty folder, 3-level nesting, a
  duplicate pair, a dead link, a special-character title) drives a new
  live end-to-end check (real rebuilt exe, Chrome for Testing headless):
  import → manually exclude two specific bookmarks (no scan, so the
  result never depends on real network classification) → export cleaned
  HTML/JSON, re-parsed by the app's own real shared parser (not
  re-testing the parser's own correctness, which the unit suite already
  covers independently) and compared structurally. Confirmed: both
  "Archive" folders survive as distinct nodes; the folder whose only
  bookmark was excluded still exports, empty, not removed; the
  originally-empty folder survives the whole pipeline; a duplicate pair
  across two folders keeps each copy under its own correct parent;
  special characters round-trip exactly; Export All stays independent of
  active exclusions (12/12 entries, both excluded bookmarks still
  present); the original fixture file's SHA-256 is unchanged before vs.
  after the entire run.
- Regression: Go test suite clean (unaffected, no `.go` file changed); JS
  unit suite 48/48; re-ran the previous pass's live Simple Mode workflow
  check (`sample-bookmarks.html`) end-to-end against the rebuilt exe --
  still correct, and its cleaned-JSON export now additionally shows the
  (correct, intended) schema change: 5 items (3 folders + 2 surviving
  bookmarks) instead of 2, since folders are no longer silently dropped.
- Rebuilt the portable release exe. New SHA-256
  `E3E9396930473EED959FD321F3FC341FCCC0DC0C8A5D252C2BC9E602E5AFFAC1`,
  7,635,456 bytes.

## Unreleased (continued, 2026-12-04 seventh pass — Simple Mode usability correction)

- **Fixed a usability defect found during the first hands-on desktop test**:
  Simple Mode could import/scan/view duplicates but could not complete a
  cleaning workflow without switching to Advanced Mode — the dead-link
  exclusion checkbox, approval checkbox, and both "Export Cleaned" buttons
  were all wrapped in an `advanced-only` block. Portable-utility-only
  change (`portable-ui/{index.html,app.js,style.css}`); no shared-engine or
  extension file touched.
- Renumbered the workflow into four explicit stages (Import / Scan / Clean
  / Review and export) in both modes. Simple Mode's Clean stage now has two
  opt-in, unchecked-by-default checkboxes: "Exclude confirmed dead links"
  (shares the existing `exportExcludeBroken` checkbox and
  `isExcludedAsBroken()` call, unchanged) and new "Exclude extra duplicate
  copies" (new `simpleDupExclude` state, default rule: keep the first entry
  per duplicate group, exclude the rest).
- New precedence rule, `explicitDupGroupUrls`: an explicit Advanced-mode
  per-group Apply (including an explicit "keep all") takes that group out
  of Simple Mode's bulk toggle from then on, in either direction — the same
  "explicit decision wins" rule `exclusionOverrideById` already applied one
  level down, now applied one level up so switching modes never silently
  overwrites a deliberate per-group choice.
- Added a "Show duplicates only" filter next to the existing "Show dead
  links only" filter (Simple Mode); both are additive (OR, not AND).
- The "Original / Excluded / To export" review summary and the
  dead-link/duplicate candidate-count badges are now shared, always-visible
  UI (previously advanced-only or a single sentence), live-updating on
  every scan result and every exclusion-affecting change.
- Visual pass: each stage reads as its own card; a prominent stat row for
  scan counters and the review summary; consistent button styling with a
  primary-action color; status cells as small colored badges instead of
  plain text. No new frameworks or dependencies.
- Rebuilt the portable release exe twice this pass — the second rebuild
  fixed a self-introduced regression (`table-layout: fixed` with percentage
  column widths, sized for Simple Mode's 5 visible columns, cramped Advanced
  Mode's 11; reverted to auto layout). Final SHA-256
  `D3E65B129AAAE0AA17162F665960E452DF15F8FE5ECC0A8B929AAE45102B90F5`,
  7,631,360 bytes.
- Regression: Go test suite clean (unaffected, no `.go` file changed); JS
  unit suite 41/41 (unaffected, no `src/*.js` file changed). Live-verified
  headlessly via Chrome for Testing + the real rebuilt exe: full Simple
  Mode workflow with real exported file content (Blob-content captured and
  checked directly, not assumed) matching the expected kept/excluded set;
  mode-switch preservation of exclusion state; the new explicit-override
  precedence; Export All's continued independence from any active
  exclusion; original input file hash unchanged after the full run.
  Screenshots: `screenshots/simple_mode_full_workflow_20261204.png`,
  `screenshots/advanced_mode_full_workflow_20261204.png`.
- **Pre-existing defect found, not introduced by and not fixed in this
  pass** (out of scope — a targeted usability correction, not a general
  redesign): the portable utility does not actually preserve folder
  hierarchy on export, contradicting an earlier assessment's claim.
  `handleImportFile()` has always discarded folder pseudo-entries at import
  (`items.filter((it) => it.url)`, present since commit `9d33c6e`), but
  `buildNested()` (`src/importexport.js`) can only reconstruct a folder
  header from an explicit `isFolder: true` entry — with none ever present,
  every entry silently attaches to the root instead. The browser extension
  does not have this gap (`dashboard.js` keeps folder entries in a separate
  `flatEntries` list specifically for export). Confirmed via `git blame`
  that this line predates this session; flagged for a separate decision,
  not touched here.

## Unreleased (continued, 2026-12-04 sixth pass — portable cleaning workflow implemented)

- **Implemented the approved portable cleaning workflow** from
  `PORTABLE_CLEANING_WORKFLOW_ASSESSMENT_20261204.md`, closing the
  duplicate-keep-picker parity gap against the extension and the original
  spec. Portable-utility-only change (`portable-ui/app.js`, `index.html`,
  `style.css`); no shared-engine or extension file touched.
- New per-group duplicate keep-picker (ported from the extension's
  Duplicates tab), keyed by row id rather than URL so two identical-URL
  rows can be decided independently — the entire point of picking "which
  copy to keep." Includes a "Keep all copies (no exclusion)" option.
- New per-row "Exclude" checkbox (advanced-only), reversible, authoritative
  over both the bulk dead-link checkbox and the duplicate picker in either
  direction.
- New always-visible inline exclusion review (`#exclusionReview`) — a
  headline count in both modes, an itemized reason list advanced-only.
- New explicit-approval gate: "Export Cleaned" buttons stay disabled until
  an "I have reviewed..." checkbox is ticked, and any further exclusion
  change automatically re-disables them.
- Renamed/clarified: the original "Export as HTML/JSON" buttons are now
  explicitly "Export All as HTML/JSON" and always export every entry
  unconditionally (new `exportAllEntries()`, `bookmarks-export.*`
  filenames); "Export Cleaned as HTML/JSON" (new, `bookmarks-cleaned.*`)
  applies the exclusion-set decision instead of the old two-checkbox
  ad hoc filter from the previous pass.
- Reused `isExcludedAsBroken()` (this session's earlier export-correctness
  fix) unchanged inside the new `isExcluded()` — manual verification
  overrides continue to take precedence, now inside the richer workflow.
- Live-verified end-to-end with the rebuilt exe and real downloaded files:
  duplicate pick/Apply, bulk-dead marking, a conflicting-reasons case
  (manual keep overriding a bulk-dead mark), the approval gate, undo
  (reverting to "keep all copies"), and Export All's independence from any
  active exclusion. Full detail: `FUNCTIONAL_VERIFICATION_MATRIX.md`'s new
  "Portable cleaning workflow" section.
- Regression: Go test suite fresh run clean (unaffected), JS unit suite
  41/41 (unaffected). Rebuilt exe — new SHA-256
  `E643BD73C908FC5BA76F95372A3275FF078FF35B7A43D8266626A9E3B6FC8795`,
  7,622,656 bytes.
- Data-integrity/security review: no new findings — all new state is
  in-memory only, no new persistent store, no `innerHTML`, no new network
  path, approval enforced at both UI and function level.
- Two sanitized screenshots (Advanced mode results table + duplicate
  picker/export section) retained at `N:\chromium-bookmark-manager\screenshots\`
  for management design review (new `.gitignore` entry, not committed).
  Screenshot capture became intermittently unreliable partway through this
  session (environment/CDP issue, not a product defect) — remaining
  behavior verified via DOM queries and real downloaded file content.

## Unreleased (continued, 2026-12-04 fifth pass — manual-verification export defect fixed, both products)

- **Fixed the manual-verification export defect identified in
  `PORTABLE_CLEANING_WORKFLOW_ASSESSMENT_20261204.md`**: export-exclusion
  filtering (`getExportEntries()` in the extension, `exportCleaned()` in
  the portable utility) previously ignored manual verification entirely
  when deciding "exclude confirmed-broken." Added one new shared function,
  `isExcludedAsBroken(result, manualRecord)` (`src/linktest.js`): an
  explicit manual `'ok'`/`'broken'` verdict now takes precedence over the
  automated classification either direction; `'unverified'`/no record
  falls back to the existing `isConfirmedBroken()` unchanged, so uncertain
  and untested results remain exactly as protected as before. One-line
  change at each of the two export call sites; no other `isConfirmedBroken()`
  call site touched (auto-remove, Simple-mode filter, flag-selected are
  unaffected, correctly out of scope).
- 3 new targeted unit tests (`tests/unit/linktest.test.js`) for the new
  function; full suite now 41/41.
- Rebuilt the portable release exe — new SHA-256
  `9955E196BBEDBAE3B424442F9102FA740F0919D6D35A5EAF8B1AFB9E0B728B88`,
  7,613,440 bytes.
- **Live-verified, both products, real disposable Chrome, real downloaded
  files**: baseline export (no exclusions) unaffected; manual "ok"
  protects a GET-confirmed-dead entry from exclusion; manual "broken"
  excludes an automated-working entry; duplicate-filter interaction
  composes correctly with the fix in place; export counts matched exactly
  in every round; hierarchy/path/metadata preserved. Full detail:
  `FUNCTIONAL_VERIFICATION_MATRIX.md`'s new "Manual-verification export
  defect" section.
- Regression: Go test suite fresh run `ok bookmarkutility 1.103s`
  (unaffected, no `.go` file changed).
- Data-integrity/security review: pure data-selection logic, no new I/O,
  no mutation of `resultsByUrl`/`manualVerificationByUrl`, no new
  permission or network surface, no change to HTML-escaping/generation
  functions.

## Unreleased (continued, 2026-12-04 fourth pass — portable cleaning-workflow assessment, design only)

- **Assessment only, nothing implemented**: inspected the portable
  application against the target workflow "import → scan → identify dead
  links and duplicates → mark unwanted entries → review proposed
  exclusions → export cleaned file." Full findings:
  `PORTABLE_CLEANING_WORKFLOW_ASSESSMENT_20261204.md`.
- **Real gap found against the original agreed spec** (`N:\plans\melodic-crunching-ritchie.md`
  item 2, "user manually picks which copy(ies) to keep, per group"): the
  extension's Duplicates tab already implements this correctly
  (per-group radio picker); the portable utility's equivalent section is
  read-only and `exportCleaned()` hardcodes "keep first occurrence" with
  no user choice. Elevated to highest priority in the proposed design.
- **Real gap found, cross-cutting both products**: export filtering
  (`exportCleaned()`/`getExportEntries()`) never consults
  `manualVerificationByUrl` — a manual "OK" override does not protect an
  entry from blanket dead-link exclusion, and a manual "Broken" mark has
  no effect on export filtering either.
- Confirmed already-satisfied, needing no change: the "never auto-confirm
  uncertain results as dead" constraint (`isConfirmedBroken()` already
  requires GET-confirmed 404/410 specifically); folder hierarchy/order/
  metadata preservation on export; original-file overwrite protection
  (structural, not just conventional).
- Proposed minimum design (not built): an in-memory, non-persistent
  per-entry exclusion set populated by a duplicate keep-picker (ported from
  the extension) and per-row exclude checkboxes, plus an always-visible
  review summary before export — explicitly avoiding any new persistent
  store, new dependency, or modal (to sidestep the `[hidden]` CSS class of
  bug found earlier this session if that pattern is ever reused).

## Unreleased (continued, 2026-12-04 third pass — portable Stop Scan available in Simple mode)

- **Part A, authorized correction**: removed the `advanced-only` class from
  `portable-ui/index.html`'s `#btnStopScan`, making it visible in Simple
  mode (previously Advanced-only, the one noted inconsistency from the
  prior pass). No change to the cancellation mechanism itself
  (`portable-ui/app.js`'s `scanStopRequested`/`scanActive` untouched).
  Rebuilt the release exe to embed the change — new SHA-256
  `443B6D9C77C8FB3C822F614242A0E5D98EEEC48BCFA491F48B9AAE2694AAD57A`,
  7,612,928 bytes.
- Live-verified in Simple mode, real disposable Chrome + the real built
  exe, using the existing `tests/fixtures/scan-cancel-fixture.html`: Stop
  Scan correctly appears during an active scan without switching modes;
  clean cancellation (2 in-flight settled as real results, 8 never-
  dispatched stayed "Not checked yet"); normal full completion of a
  follow-up scan. Regression: Go test suite fresh run `ok bookmarkutility
  1.156s`, JS unit suite 38/38 — both unaffected (no logic file changed).

## Unreleased (continued, 2026-12-04 second pass — extension Stop Scan, closing the cancellation parity gap)

- **Added a Stop Scan control to the browser extension**, closing the one
  functional gap identified after the permission-grant session: the
  extension had no way to cancel an in-progress scan (only the portable
  utility did). Reused the existing shared-engine cancellation mechanism
  unchanged — `#btnStopScan`'s click handler sets the same `stopRequested`
  flag `testEntries()` already polled via `runLinkTests({ shouldStop })`
  (previously only ever set by `window.beforeunload`). No second scanning
  engine, no new architecture: `src/linktest.js` was not touched.
- Per explicit instruction, the button is visible in **both** Simple and
  Advanced mode (the portable utility's equivalent is Advanced-only — a
  noted, intentionally unresolved inconsistency, see
  `FUNCTIONAL_VERIFICATION_MATRIX.md`).
- Wrapped the scan body in `try/finally` so `testRunActive`/the Stop
  button/the live-testing banner always reset even on an unexpected error
  — matching the hardening already present in `portable-ui/app.js`.
- Added a distinct "Stopped — X/Y tested" status message (vs. plain
  "X/Y tested" for a normal completion), satisfying the requirement for a
  clear stopped-scan status beyond what the portable utility itself shows.
- **Live-verified end-to-end** (real disposable branded-Chrome profile, real
  `chrome.bookmarks`, real public `httpbin.org`/`example.com` network
  calls, actual rendered screenshots — not just programmatic clicks, per
  this session's explicit instruction after the prior modal-CSS defect):
  normal full completion; cancellation with 2 genuinely in-flight requests
  (settled correctly, recorded as real results) and 6 genuinely
  never-dispatched requests (stayed "Not checked yet", clearly distinct
  from any dead/confirmed status); all 8 prior completed results across two
  scan rounds retained unchanged; a subsequent "Test All" click (no reload)
  correctly picked up only the remaining untested entries and completed
  normally; `chrome.bookmarks.getChildren()` confirmed byte-identical
  titles/URLs/order before and after, across all 14 test bookmarks used.
- Regression: full JS unit suite re-run, **38/38, 0 regressions**; Go
  portable-backend test suite re-run, **`ok bookmarkutility 1.083s`**
  (unaffected — no portable-side file was touched). Security delta review:
  no new findings (see `FUNCTIONAL_VERIFICATION_MATRIX.md`).

## Unreleased (continued, 2026-12-04 — permission grant completed; real defect found and fixed)

- **Completed the last remaining human-only verification item**: one-time
  optional-host-permission grant, done in a disposable branded-Chrome
  profile (unpacked load via `chrome://extensions`, Developer Mode enabled
  programmatically to save a step, native folder-picker and the permission
  prompt itself both genuinely human-driven). `chrome.permissions.contains()`
  confirmed `true` afterward.
- **Found and fixed a real, release-blocking defect while doing this**:
  `dashboard.css`'s `.modal-overlay` rendered on *every* dashboard load,
  full-viewport, blocking all interaction, regardless of the element's
  `hidden` attribute — an author CSS rule (`display: flex`) always beats the
  browser's own default `[hidden]{display:none}` rule, specificity
  notwithstanding. Never caught before because every prior automated
  verification clicked through it via `element.click()`, which doesn't
  depend on visual rendering. Fixed with one added rule,
  `.modal-overlay[hidden] { display: none; }`. Verified both directions
  (hides when hidden, still shows when legitimately triggered) and via a
  real human-driven scan afterward. Full detail, reproduction evidence:
  `FUNCTIONAL_VERIFICATION_MATRIX.md`'s "Real defect found and fixed" section.
- **Real-network dead-link scanning verified live in the extension for the
  first time**, converting the matrix's last "Blocked" rows to "Verified":
  3 real `chrome.bookmarks`-seeded public URLs (`example.com`) correctly
  classified as Working (200, HEAD), Redirected (plain-language explanation
  shown), and Dead link — confirmed (404, **method: GET**, proving the
  GET-confirmation step actually ran). Redirect classification is now
  verified live through the extension, not just unit-tested.
- Full unit suite re-run after the CSS fix: **38/38, 0 regressions**
  (expected for a pure CSS change).
- `CONSOLIDATED_INTERACTIVE_CHECKLIST.md` updated: the one remaining
  human-only item is resolved, not outstanding.

## Unreleased (continued, 2026-12-03 seventh pass — security delta review + Edge compatibility)

- **Security delta review** of every shipped-code change since the last
  full review: no new findings. Assessed the standing redirect-target-
  recheck limitation (extension-only; the portable utility's Go backend
  already re-checks every redirect hop, confirmed this session) and
  concluded it remains correctly disclosed, low-severity, and not a
  release blocker — not fixed, consistent with the original assessment.
  See `FUNCTIONAL_VERIFICATION_MATRIX.md`'s new "Security — delta review"
  section.
- **Edge compatibility verified live** on the existing Edge install (no
  new install): both distribution options confirmed working via real API
  calls, not assumed from "Chromium-based" or from lacking a dedicated
  testing distribution. `tests/cft-driver.ps1` gained an optional
  `-BrowserPath` parameter (backward-compatible default) to reuse the
  existing CDP driver against Edge instead of writing new infrastructure.
  Real finding: `--load-extension` works on branded Edge (an earlier
  untested assumption that it wouldn't was wrong); and Edge's first-run
  bookmark import fires even with `--no-first-run`, confirmed one-
  directional and non-persistent (no trace left in the real Chrome
  profile). See `tests/EDGE_COMPATIBILITY.md`.

## Unreleased (continued, 2026-12-03 sixth pass — portable utility feature parity: manual verification + retest)

- **Closed a real feature-parity gap against the original spec (item 5,
  "individual + bulk retest; manual verification flag, kept separate from
  automated status")**: the browser add-on already had both; the portable
  utility had neither, despite the shared `storage.js` adapter and the Go
  backend's `manualVerification` store already supporting it generically —
  a pure view-layer gap. Added to `portable-ui/` (`app.js`, `index.html`):
  a per-row Unverified/OK/Broken manual-verification select (Advanced-only,
  persisted via a new `storage.getManualVerificationByUrl()` helper
  mirroring the existing `getResultsByUrl()`), a per-row "Retest" button
  (individual, forced), and a bulk "Retest Failed" button. `runScan()`
  generalized to accept an explicit entry list and `{forceRetest}` instead
  of always operating on every entry and never force-retesting. No changes
  to `main.go` or any `src/*` engine file — the Go backend's generic
  storage endpoints already handled this store by name.
- Verified live via CDP against the real backend: manual-verification
  value round-trips correctly through the Go backend's JSON storage
  (set → re-import same file in the same session → read back correctly);
  individual retest re-ran exactly the one targeted URL; bulk Retest
  Failed correctly found and re-ran exactly the failed subset. Full unit
  suite re-run, still 38/38, 0 regressions (the change is additive;
  `src/storage.js`'s new helper has no existing test harness coverage for
  IndexedDB-backed code, consistent with how `getResultsByUrl()` itself
  has never been unit-tested either — verified via the real backend
  instead, matching this project's established approach for storage-layer
  behavior).

## Unreleased (continued, 2026-12-03 fifth pass — large-scale benchmarks, fixture fix, extension benchmark retraction)

- **Large-scale portable backend benchmarks measured against the local
  fixture server** at 100/1,000/10,000 bookmarks (never public sites) —
  see `BENCHMARKS.md`. Throughput ranged 188–232 URLs/sec; memory stayed
  under 20MB even at 10,000 bookmarks (19,061 actual HTTP requests).
- **Found and fixed a real bug in `tests/fixtures/server.py`**: the
  query-string suffix used to vary repeated requests to the same route
  broke the server's own status-code/delay parsing, silently defaulting
  to 404/0ms. Fixed by stripping the query string before parsing.
- **Proved the `/api/probe` concurrency cap (429) live**, not just by
  code review: a `RunspacePool`-based test tuned to force genuine
  queuing-past-budget produced 16×200/14×429 against the semaphore
  cap of 8. Traced the 429 path to confirm it can never be classified
  as confirmed-dead.
- **Retracted the previous round's extension-side 100/1,000/10,000
  benchmark numbers** — they measured the speed of instant
  CORS/permission-rejection failures (a fresh disposable profile has the
  optional host permission ungranted, and Chrome has no supported way to
  silently pre-grant it — confirmed via W3C WebExtensions issue #260),
  not real network scans. Not reported as valid results anywhere in this
  release's documentation. The portable backend's numbers above are
  unaffected and are the primary validated large-scale evidence.
- Added `FUNCTIONAL_VERIFICATION_MATRIX.md`: a full implemented-vs-
  runtime-verified-vs-blocked breakdown for every required functional
  area, for both distribution options separately.
- **Donation support links added to both distribution options**: new
  shared `src/donation.js` renders one small, static, muted footer link
  ("Support on Ko-fi") in `dashboard.html` and `portable-ui/index.html`.
  No pop-ups, reminders, tracking, or payment-processing code. PayPal is
  a `null` placeholder, not an invented link — ready to fill in later
  without touching any other file. Chrome Web Store / Edge Add-ons
  donation-link policy verified via web search, not assumed — see
  `RELEASE_PLAN.md` section 7.
- `CONSOLIDATED_INTERACTIVE_CHECKLIST.md` added: every remaining
  human-only verification step collected into one list, so testing isn't
  interrupted one check at a time.

## Unreleased (continued, 2026-12-03 fourth pass — optimization + completion)

- **Measured size optimization**: `-ldflags="-s -w" -trimpath` on the Go
  build: 11,032,064 → 7,608,832 bytes (-31%), plus removes the developer's
  Windows username from build-path debug metadata (verified present in
  the unoptimized build, absent in the optimized one — a real privacy
  fix, not just size). Separate `build-release.ps1` (optimized, what
  ships) and `build-dev.ps1` (full debug info, for diagnosing bug reports)
  scripts added.
- **Found and fixed a real memory issue**: `doProbe()` constructed a new
  `http.Client`/connection pool on every single request. Measured impact
  of fixing it (one shared client/transport, reused across all probes):
  working-set memory during a 20-URL scan dropped from 50.05 MB to
  13.82 MB (-73%). Functional correctness re-verified unchanged after the
  fix (same GET-confirmed classifications).
- **Full performance baseline measured**, not estimated — see
  `BENCHMARKS.md`: executable size, startup (cold/warm, plus isolating
  that the first number measured included SMB network-share overhead
  unrelated to the program itself), idle/scan memory, scan CPU, shutdown
  time (167ms), residual processes (0).
- **Bounded server-side concurrency** added to `/api/probe` (semaphore,
  cap 8) as a backstop independent of the JS orchestration's own
  concurrency=5/per-domain=2 logic — a buggy or compromised frontend can't
  fire unbounded concurrent outbound requests through the local API.
- **Full storage adapter completed**: all six stores (`results`, `flags`,
  `backups`, `settings`, `reviewWorkspace`, `manualVerification`) now have
  correct keyPath/autoIncrement semantics in the Go backend, not just
  `results` as in the first prototype pass. Verified directly: autoIncrement
  keys assigned correctly (1, 2, ...), string-keyed stores round-trip
  correctly.
- **Portable UI gained Simple/Advanced mode** (Simple always the default,
  never persisted — same rule as the browser extension), a Duplicates view
  (Advanced-only), raw HTTP/Method/Time columns (Advanced-only), a
  "Show dead links only" filter (Simple), and **scan cancellation** (Stop
  Scan button; already-completed results stay persisted, matching the
  browser extension's interrupted-scan-recovery guarantee).
- **Solved the recurring confirm()/alert() automation problem at the
  architecture level**: replaced native `confirm()`/`alert()` in the
  browser extension's `dashboard.js` with a small custom DOM modal.
  Trivially scriptable (plain element clicks, no CDP dialog-event
  wrangling needed — multiple native-dialog automation attempts earlier
  this session had failed or been unreliable). Also more consistent,
  non-native-chrome-styled UI across browsers. Verified end-to-end against
  the real extension: manual remove → backup → recover, and duplicate
  cleanup, all now confirmed working via real `chrome.bookmarks` calls
  (previously blocked entirely by the native-dialog automation gap).
- **Testing environment safety hardened**: `tests/cft-driver.ps1` gained
  `Start-BkuBackend`/`Stop-BkuBackend`, the only sanctioned way to launch
  the portable backend for testing — always forces test-mode
  (`BKU_NO_AUTOOPEN=1`) in the child process's own environment block, so
  the mistake that caused an earlier incident (a stray tab possibly
  opened in the real Edge browser) is now structurally impossible to
  repeat in future test code, not just remembered.
- **Security re-verified against the final optimized build**, not just
  the earlier prototype: all auth/Origin checks re-confirmed (401/401/403),
  no leaked local paths (re-confirmed on the rebuilt binary), heartbeat
  watchdog's independence from scan state verified by code review
  (explicitly checked that it cannot fire during a legitimate active scan
  or brief inactivity). Full results: `tests/PORTABLE_SECURITY.md`.
- Live network link-testing permission-grant automation: investigated
  further (plain click, real synthetic click, screenshot verification) —
  confirmed Chrome for Testing cleanly denies the optional host-permission
  request (no hang, no visible native prompt) regardless of gesture type;
  this is a real environmental constraint of the automation target, not a
  bug, and not solved this round.

## Unreleased (continued, 2026-12-03 third pass)

- **Rebranded: Bookmark Utility, by Holistic Data.** New application icon
  (the existing frog/JW icon-only mark from `N:\Logos`, original file
  unchanged) replaces the placeholder blue circles in `icons/`, plus
  master copies in `branding/`. Updated `manifest.json`, `dashboard.html`,
  `README.md`.
- **CORS proof-of-concept confirmed a plain-HTML portable app cannot do
  reliable dead-link testing** (every cross-origin `fetch()` from a plain
  page failed identically, working page and real 404 alike) — that
  architecture is rejected, not pursued in reduced form.
- **Two narrow adapter points added to the shared engine, zero behavior
  change for the browser extension (36/36 unit tests still pass before
  and after):** `src/linktest.js` exports `setHttpProbe()` (defaults to
  the existing browser `fetch()` code, now named `browserFetchProbe`);
  `src/storage.js` exports `setStorageBackend()` (defaults to the existing
  IndexedDB code). Every classification/duplicate/import-export rule
  stays in these same files for both distribution options — only the raw
  network/storage primitive is swappable.
- **Portable prototype built and runtime-verified against real external
  sites**: a Go backend (`main.go`, embeds `portable-ui/` + `src/` via
  `go:embed`) performs the actual HTTP HEAD/GET (unrestricted by browser
  CORS) and persists scan results to a JSON file beside the executable.
  Measured executable size: **10.52 MB** (not estimated). Verified
  end-to-end: HEAD→GET fallback, GET-confirmed 404 classification,
  private-address exclusion, and file-based result persistence all work
  correctly through the real binary against real external hosts.
  Security/lifecycle checklist and test results: `tests/PORTABLE_SECURITY.md`.
- Go toolchain installed locally for this (`%USERPROFILE%\GoPortable\`,
  portable zip, no admin/registry changes) — approved this session.

- **Runtime-verified against the real extension for the first time**,
  using a new reusable test driver (`tests/cft-driver.ps1` + Chrome for
  Testing, see `tests/AUTOMATED_EXTENSION_TESTING.md`): mode defaults to
  Simple on real load, read fidelity, duplicate detection, Simple-mode
  plain-language rendering, and — most importantly — the original
  2026-12-02 flagging defect is **confirmed not reproducible**: a real
  click-driven flag/unflag round trip correctly changed a real bookmark's
  title `Dead 1` → `[404] Dead 1` → `Dead 1`.
- Local git repository initialized (not pushed, no public repo).
- Two narrow, specific automation gaps remain and are documented rather
  than papered over: automating a `confirm()` dialog's acceptance (blocks
  automated testing of manual Remove / duplicate-cleanup) and automating a
  `chrome.permissions.request()` grant (blocks automated live-network
  link-testing). Both fail closed (nothing happens) when unanswered,
  confirmed — not a safety concern, just an unfinished test-automation
  capability.
- `RELEASE_PLAN.md` added: cross-browser/store distribution research,
  pending user decisions (license, target store order) before that
  workstream proceeds further.

## Unreleased

- Dashboard now has two UI modes: **Simple** (default, scanning for dead
  links + reviewing results only, plain-language status, no duplicate/
  flag/remove/import-export/backup controls visible) and **Advanced**
  (full existing functionality, unchanged). Mode is a view-layer setting
  only — same engine, same safety mechanisms, no duplicated logic.
- **Revised same day:** mode is intentionally *not* remembered across
  sessions — every load, reopen, and restart always starts in Simple;
  Advanced always requires a fresh explicit click. (An earlier version of
  this change persisted the choice; that was superseded before release.)
- Auto-remove-after-test defaults OFF and is *reset* to OFF — not just
  gated — the instant Simple mode is entered (on load, or when switching
  into it), and switching to Advanced leaves it OFF; enabling it always
  requires an explicit checkbox click in Advanced, every session. The
  mutation-point guards (gating `removeEntries`/`flagSelected`/
  `unflagSelected`/`maybeAutoRemove` on live mode) remain as a second,
  independent safety layer underneath the reset.
- Advanced mode now surfaces previously-captured-but-unshown diagnostic
  detail (error message / timeout) next to a failed result's status.
- Documented the current hardcoded scan defaults (concurrency 5,
  per-domain limit 2, timeout 10s) in the Advanced mode Settings panel;
  making these configurable is recorded as a potential future enhancement,
  not built.
- Found during verification and fixed: `flagSelected()`, `unflagSelected()`,
  and `removeEntries()` (manual remove + duplicate-cleanup) had no
  logic-level mode guard, relying solely on their buttons being hidden in
  Simple mode. Added the same `uiMode === 'simple'` guard used by
  auto-remove directly to these functions, so Simple mode can never modify
  or delete a bookmark regardless of how the function is reached, not just
  because the button isn't visible.
- Found during verification and fixed: `flagSelected()`/`unflagSelected()`
  had no error handling — a rejected `chrome.bookmarks.update` call would
  fail completely silently (no title change, no alert), matching the
  unresolved 2026-12-02 defect symptom exactly. Both now catch and report
  any failure. `removeEntries()` now isolates each removal so one failure
  can't leave in-memory state inconsistent with the real bookmark tree or
  abort silently; `recoverBackup()` now reports partial failures instead of
  only logging them to the console.
- Added a unit test confirming `flaggedTitle()` throws for every
  classification except the two that are actually GET-confirmed dead
  (`not-found`/`gone`) — this was previously untested.

## 0.1.0 — initial version

- Read bookmark tree, preserve hierarchy/order (read-only).
- Exact-URL duplicate detection and grouping, manual keep/remove.
- Link testing engine: HEAD → GET fallback, GET-confirmation of 404/410,
  concurrency + per-domain limits, private/internal exclusion.
- Status grouping: Working, Redirected, Not Found, Gone, Other Error,
  Connection Failed, Skipped, Untested.
- Individual/bulk retest, manual verification (kept separate from automated
  results).
- Reversible title-prefix flagging for confirmed-broken bookmarks.
- Individual/bulk removal of confirmed-broken bookmarks; explicit opt-in
  auto-remove-after-test (default off).
- Backup-before-destructive-operation with best-effort structural recovery.
- Netscape HTML + JSON import (into a separate review workspace) and export.
- No background service worker; dashboard-tab-resident testing with
  incrementally persisted, resumable results.
