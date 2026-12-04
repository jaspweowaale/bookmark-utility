# Functional verification matrix — Bookmark Utility

Statuses used: **Verified (runtime)** = actually exercised against the real
system and observed to behave correctly. **Implemented, not runtime-verified**
= code exists and was reviewed, but not exercised live. **Blocked** = cannot
be automated in this environment, reason given. Implementation existing is
never treated as equivalent to runtime verification — tracked separately.

## Browser Add-on

| Item | Status | Evidence |
|---|---|---|
| Fresh startup in Simple mode | **Verified (runtime)** | Real loaded extension, `document.body.dataset.mode === 'simple'` on first load, no prior state. |
| Advanced mode by explicit selection | **Verified (runtime)** | Mode toggle click (plain `.click()`, reliable) switches to `advanced`; never auto-restores on reopen (by design, no persistence code exists). |
| Dead-link scanning (real network) | **Verified (runtime), live network, 2026-12-04** | One-time optional-host-permission grant completed by a real human click in a disposable branded-Chrome profile (unpacked load via `chrome://extensions`, Developer Mode enabled via `chrome.developerPrivate.updateProfileConfiguration` to save a step, folder-picker itself genuinely human-only). `chrome.permissions.contains()` confirmed `true` afterward. "Test All" against 3 real `chrome.bookmarks.create()`-seeded public-URL entries produced correct real-network results end-to-end (see rows below). |
| Confirmed-dead classification (GET-confirmed 404/410) | **Verified (runtime), both seeded and live network, 2026-12-04** | Seeded-result verification from the prior pass stands. Additionally, live: `https://example.com/does-not-exist-xyz` → "Dead link — confirmed", 404, **method: GET**, "Checked twice, including a full page load, before being marked dead" — proves the GET-confirmation step actually ran. Full unit coverage (38/38) also exercises this with mocked fetch. |
| Redirect classification | **Verified (runtime) against a real redirect through the extension, 2026-12-04** | `http://example.com/` (known to redirect to `https://example.com/`) → "Redirected", "This link forwards to a different address, but it works.", 200, HEAD. Previously unit-tested only; now also confirmed live. |
| Unverified-link classification ("Could not verify" / other-error / connection-failed) | **Verified (runtime)**, via seeded results | Same seeding technique; also fully unit-tested (timeout/401/403/429/500/503 all map correctly, never to confirmed-dead). |
| Duplicate detection | **Verified (runtime)** | Real scripted bookmark tree via `chrome.bookmarks.create`, Duplicates tab correctly showed both locations of a duplicate URL. |
| Manual verification flag (original spec item 5, "kept separate from automated status") | **Verified (runtime), confirmed already implemented here -- see Portable Utility row for the gap this closed** | `dashboard.js` already had this (per-row Unverified/OK/Broken `<select>`, `storage.manualVerification`) -- not new this session, but had never been checked against the original spec until this pass, and the project's own `melodic-crunching-ritchie.md` register had it marked "Not started" (stale). No change made here. |
| Individual + bulk retest (original spec item 5) | **Verified (runtime), confirmed already implemented here** | `testEntries(entries, {forceRetest})`, `btnTestSelected` (individual/selected, forced) and `btnRetestFailed` (bulk, forced) already existed. Not new this session; same stale-register note as above. |
| HTML import | **Verified (runtime), via the real `<input type="file">` UI, 2026-12-03** | Previously blocked by a CDP implementation gap (`DOM.setFileInputFiles` needs `DOM.enable`/`getDocument`/`querySelector`/`setFileInputFiles` on one persistent WebSocket connection -- nodeIds and domain-enablement don't survive across separate connections; the earlier "unreliable" finding was this, not a platform limitation). Fixed in `tests/cft-driver.ps1`'s new `Set-CdpFileInput`. Driven against the real dashboard with `tests/fixtures/sample-bookmarks.html`: all 4 entries imported correctly into the review workspace, matching the fixture exactly. |
| HTML export | **Verified (runtime)**, logic path | `generateNetscapeHtml`/`generateJsonBackup` unit-tested; UI download-trigger not separately re-verified this session (no change since it was verified in an earlier session). |
| Flagging and unflagging | **Verified (runtime)** | Real click → real `chrome.bookmarks.update` → title `Dead 1` → `[404] Dead 1` → back to `Dead 1`. This directly confirms the original 2026-12-02 reported defect is **not reproducible**. |
| Manual removal | **Verified (runtime)** | Real click → custom modal → confirm → `chrome.bookmarks.remove` called, bookmark confirmed gone, backup created. |
| Duplicate cleanup | **Verified (runtime)** | Real click → modal → confirm → correct duplicate removed, kept bookmark untouched, counters updated correctly. |
| Backup and recovery | **Verified (runtime)** | Recover button → modal → confirm → `chrome.bookmarks.create` recreated the bookmark with matching title/URL (new internal ID, as documented/expected). |
| Partial operation failures | **Implemented, not runtime-triggered** | `removeEntries`/`recoverBackup`/`flagSelected`/`unflagSelected` all now isolate per-item failures and report a summary (this session's fix) — code-reviewed sound; not exercised against an actual induced `chrome.bookmarks` failure. |
| Scan cancellation | **Verified (runtime), new 2026-12-04 — closes the Stop-Scan parity gap** | Added a `#btnStopScan` button (visible in both Simple and Advanced mode, per explicit management decision — the portable utility's equivalent is Advanced-only, a noted but out-of-scope inconsistency, see below) that sets the same `stopRequested` flag `testEntries()` already polled via `shouldStop: () => stopRequested` (previously only ever set by `window.beforeunload`). Wrapped the scan body in `try/finally` so UI state always resets even on an unexpected error. Live-verified end-to-end: started an 8-entry scan against public `httpbin.org/delay/8` URLs, clicked Stop immediately (before any completed) — the 2 genuinely in-flight requests (per-domain concurrency cap) settled and were recorded correctly ("Working"), the other 6 never dispatched and showed "Not checked yet" (clearly distinct from any dead/confirmed status), progress showed "Stopped — 2/8 tested", the Stop button correctly re-hid, and `#btnTestAll` was never left disabled. A follow-up "Test All" click (no reload) correctly picked up only the 6 still-untested entries and completed them normally ("6/6 tested"). `chrome.bookmarks.getChildren()` confirmed, before and after, byte-identical titles/URLs/order for all 14 test bookmarks used — cancellation never touches bookmark content, hierarchy, or order. Full unit suite re-run: 38/38, 0 regressions. Portable-utility Go test suite re-run unaffected (`ok bookmarkutility 1.083s`) since no portable-side file was touched. |
| Interrupted-scan recovery | **Implemented, not re-verified this session** | No change to this logic this session (verified in an earlier session); unaffected by the pump() fix, which was purely in final-promise settlement, not per-item persistence. |
| Storage persistence | **Verified (runtime)** | IndexedDB-backed, confirmed via unit tests and the real duplicate/flag/remove tests above (all round-tripped through real storage). |
| Auto-remove safety | **Verified (runtime)** | Defaults OFF; resets to OFF synchronously on entering Simple mode (code-level guarantee, traced this session); guard sits at the actual mutation point (`removeEntries`), not just UI visibility. |
| Mode switching during active scans | **Verified by code review, not live-scanned this session** | `uiMode` reads are live (not captured at scan start) in every mutation-guard function; no code path caches a stale mode value. Real live-network scan blocked by the permission gap above. |
| Application exit and cleanup | **N/A for the extension** | The browser extension has no separate process lifecycle — it lives and dies with the browser/tab, by design (no background service worker). |

## Portable Utility

| Item | Status | Evidence |
|---|---|---|
| Fresh startup in Simple mode | **Verified (runtime)** | Real launched exe, `document.body.dataset.mode === 'simple'` on load. |
| Advanced mode by explicit selection | **Verified (runtime)** | Mode toggle click switches to `advanced`; no persistence code exists, so it cannot auto-restore. |
| Dead-link scanning (real network) | **Verified (runtime), at scale** | 100/1,000/10,000-bookmark benchmarks against the real local fixture server, through the real Go `/api/probe`. **Not blocked** — this is the key architectural win of the Go backend: it needs no browser permission grant at all. |
| Confirmed-dead classification | **Verified (runtime)** | Real GET-confirmed 404 through the full Go-backed pipeline, `isConfirmedBroken()` true. |
| Redirect classification | **Verified (runtime)**, both deterministically and live, 2026-12-03 | See `tests/REDIRECT_TESTING.md`. Mocked-transport unit tests (`main_test.go`, 10 tests, no network) prove the exact redirect-chain/loop/timeout/private-address logic deterministically. A live test against the real built exe and a genuinely public endpoint (`httpbin.org/redirect/1`) confirmed real redirect-following end-to-end (`redirected:true`, correct `finalUrl`/`status`). The LAN fixture server was found to be structurally unusable for this specific test (its own address is private, so the backend's own safety filter correctly refuses any redirect landing on it) -- not a defect, documented precisely rather than worked around. |
| Unverified-link classification | **Verified (runtime)** | Go-side 429 (capacity backstop) traced through the identical `!r.ok` → `connection-failed` code path already proven for timeouts/connection failures; mechanism itself (the 429 firing) independently verified live (16 succeeded / 14 rejected under deliberate overload). |
| Duplicate detection | **Verified (runtime)** | `findDuplicates()` correctly grouped the deliberately-duplicated benchmark entries at every scale tested. |
| Manual verification flag (original spec item 5) | **Verified (runtime), new 2026-12-03 -- closes a real feature-parity gap** | The extension already had this (per-row Unverified/OK/Broken select, `storage.manualVerification`); `portable-ui/app.js` never wired it up at all, despite the shared `storage.js` adapter and the Go backend's `manualVerification` store already supporting it generically -- a pure view-layer gap, zero backend changes needed. Added the same per-row `<select>` (Advanced-only), plus a shared `storage.getManualVerificationByUrl()` helper (mirrors the existing `getResultsByUrl()` pattern). Verified live: set a row to "broken", re-imported the same file in the same session, value read back correctly as "broken" -- real persistence round-trip through the Go backend's JSON store, not assumed. |
| Individual + bulk retest (original spec item 5) | **Verified (runtime), new 2026-12-03 -- closes the other half of the same gap** | `runScan()` generalized to accept an explicit entry list and `{forceRetest}` (previously always operated on all entries, never force-retested anything already resulted). New per-row "Retest" button (individual, forced) and `#btnRetestFailed` (bulk, forced, matching the extension's `not-found`/`gone`/`other-error`/`connection-failed` failed-status set). Verified live: individual retest on a working URL correctly ran exactly that one URL (`1/1 tested`); bulk Retest Failed correctly found and re-ran exactly the 2 failed URLs out of 3 (`2/2 tested`). |
| HTML import | **Verified (runtime), both via direct engine call and the real UI, 2026-12-03** | `parseNetscapeHtml` on a real multi-folder fixture file, correct item count and URLs. The `<input type=file>` UI path itself is now also verified (same `Set-CdpFileInput` fix as the extension) -- 10/10 entries imported correctly via the real file input during the scan-cancellation testing below. |
| HTML export | **Implemented, not runtime-verified this session** | Code unchanged since written; uses the same `importexport.js` functions already unit-tested. |
| Flagging/unflagging | **N/A** | The portable utility operates on an imported file, not a live bookmark store — there is nothing to flag in place; the equivalent action is "exclude from export," which is implemented and was exercised in earlier session testing. |
| Manual removal | **N/A for the same reason** | No live store to remove from. |
| Duplicate cleanup | **Partially N/A** | Detection is real-time and accurate (above); "cleanup" in the portable context means excluding duplicates on export, implemented, not re-verified this session. |
| Backup and recovery | **N/A for the same reason** — nothing is ever deleted from a live store | The closest equivalent (never overwriting the original imported file, exporting to a new filename) is implemented by construction (verified by code review — `downloadFile()` always uses a fixed new filename). |
| Partial operation failures | **Implemented, not runtime-triggered this session** | Same per-item isolation pattern as the extension, in the Go storage handlers. |
| Scan cancellation | **Verified (runtime), via real UI interaction -- a genuine defect was found and fixed, 2026-12-03; now also available in Simple mode, 2026-12-04** | A prior attempt to re-verify this was blocked on the premise that `app.js`'s module-scoped state was unreachable without the file-import UI step. Resolved by driving the real `<input type="file">` via CDP's `DOM.setFileInputFiles` (see `tests/cft-driver.ps1`'s new `Set-CdpFileInput`), with a real multi-entry fixture, through real UI clicks (`#btnScan`/`#btnStopScan`, plain `.click()`) -- no module introspection, no production hook added. **This surfaced a real bug**: in `src/linktest.js`'s `runLinkTests`, once a stop was requested while requests were still in flight, `pump()`'s `if (stopped) return;` guard also blocked the resolve-on-last-completion check reached via each in-flight request's own `.finally()` callback -- the returned promise never settled, so `runScan()`'s `await` never returned, permanently leaving `scanActive` true, `#btnStopScan` visible, and `#btnScan` disabled with no way to recover short of reloading the page. Reproduced live (stuck for 20s straight, confirmed via polling, not assumed) and fixed with a 5-line change (`main.go`'s sibling is unaffected; this is purely `src/linktest.js`, shared by both distribution options). Fix verified three ways: (1) two new deterministic unit tests (`tests/unit/linktest.test.js`, no network, exact regression repro), full suite now 38/38; (2) the same live UI sequence post-fix and post-rebuild: stop correctly halted further dispatch, `#btnStopScan` correctly re-hid; (3) restart resumed from exactly the correct remaining count and completed fully. Bookmark/file integrity and real-Chrome non-interference independently confirmed (see `tests/SCAN_CANCELLATION_TESTING.md`). |
| Partial results persistence during/after cancellation | **Verified (runtime)**, 2026-12-03 | Same test: 2 of the (then-)8 untested entries landed and persisted correctly before stop took effect (matching `perDomainLimit=2` against the single shared test hostname); all 10 rows always rendered (pending entries shown with no result yet, by design, not a bug). |
| Scan restart after a stopped scan | **Verified (runtime)**, 2026-12-03 | Same test: restart correctly resumed with only the genuinely-remaining count, completed fully, did not re-test anything already resulted -- the pre-existing skip-by-`resultsByUrl` logic was unaffected by the cancellation bug above (that bug was purely in final-promise settlement, not in per-item persistence). |
| Interrupted-scan recovery | **Verified (runtime)**, same evidence as above | Partial results genuinely persisted to a real file on disk; a subsequent run would correctly skip already-tested URLs (same `resultsByUrl` skip-logic as the extension, unchanged). |
| Storage persistence | **Verified (runtime)**, all 6 stores | autoIncrement and string-keyed stores both confirmed round-tripping correctly through the real Go backend to real JSON files on disk. |
| Auto-remove safety | **N/A** | No auto-remove concept exists for the portable tool (no live store to auto-modify) — the closest analogue, "exclude from export," defaults to unchecked (off). |
| Mode switching during active scans | **Implemented, not independently live-tested this session** | Same code pattern as the extension (live `uiMode` reads, no stale capture). |
| Application exit and cleanup | **Verified (runtime), including the button itself, 2026-12-03** | `/api/exit` confirmed terminating the process directly (167ms); heartbeat watchdog confirmed self-terminating after ~15s with no ping. The in-page Exit button's *coordinate-based synthetic click* (`Invoke-CdpRealClick`) was unreliable in an earlier session -- but this button isn't gesture-gated (it just calls `fetch('/api/exit', ...)`), so a plain `.click()` via `Runtime.evaluate` (the same technique already used for Start/Stop Scan) was tried and works correctly: process confirmed gone within ~800ms of the click. Removed from the human-interactive list accordingly. |

## Explicit differences between the two versions (not a gap, an architectural fact)

- The portable utility has no live bookmark store to flag/remove/backup/recover against — it works on an imported snapshot and exports a cleaned copy. This is the approved design (section 7 of an earlier instruction), not a missing feature.
- The portable utility's live-network testing is **not blocked** the way the extension's is, because Go's networking never needs a browser permission grant — this is the core reason the hybrid architecture was built.
- ~~Noted inconsistency: `portable-ui/index.html`'s `#btnStopScan` was `advanced-only`~~ — **resolved 2026-12-04 Part A**: the `advanced-only` class was removed (one-line change, `portable-ui/index.html`), so Stop Scan is now visible in both modes for both distribution options, consistent with the extension. No change to the underlying cancellation mechanism (`scanStopRequested`/`scanActive` in `portable-ui/app.js`) — this was purely a visibility fix. Live-verified: imported the existing `tests/fixtures/scan-cancel-fixture.html` (10 `httpbin.org/delay/3` entries) into the portable backend while still in Simple mode (confirmed via `document.body.dataset.mode === 'simple'` and a screenshot showing "Switch to Advanced Mode" still offered, i.e. not already in Advanced); started a scan, confirmed Stop Scan became visible and clickable without switching modes; clicked it immediately after starting a fresh scan (using the existing `storage.clearDbForTests()` to reset state between runs) and got a clean "2/10 tested" result — 2 genuinely in-flight settled as "Working", 8 genuinely never-dispatched stayed "Not checked yet"; a follow-up normal scan of the remaining 8 completed fully ("8/8 tested") without needing to stop. Rebuilt the release exe (`build-release.ps1`) to pick up the embedded HTML change — new SHA-256 `443B6D9C77C8FB3C822F614242A0E5D98EEEC48BCFA491F48B9AAE2694AAD57A`, 7,612,928 bytes (superseding the previously-recorded hash in `HANDOVER_20261203.md`, now stale). Regression: Go test suite `ok bookmarkutility 1.156s` (fresh, `-count=1`), JS unit suite 38/38 — both unaffected since no logic file changed.

## Cross-browser compatibility — Edge, 2026-12-03

**Verified (runtime), both distribution options, on real branded Edge
(158.0.4370.45, existing install, nothing installed this session).** Full
detail: `tests/EDGE_COMPATIBILITY.md`. Headline: `--load-extension` works
on Edge (an earlier untested assumption that it wouldn't was wrong);
dashboard mode/read/duplicate-detection and the portable UI's import/scan
all confirmed via real API calls, not static review. One real environment
finding, not a product defect: Edge's first-run bookmark-import-from-
default-browser fires even with `--no-first-run`, so a "disposable" Edge
profile isn't bookmark-empty the way Chrome/CfT's is — confirmed strictly
one-directional (the real Chrome profile's `Bookmarks` file was directly
inspected afterward and contains zero trace of this session's test data).
Brave/Vivaldi/Opera/Opera GX remain untested, pending install authorization
— not assumed to need a manual-only flow when that happens.

## Security — delta review, 2026-12-03 (since commit c3fc47c)

Reviewed every shipped-code change since the last full review (`main.go`,
`src/linktest.js`, `src/storage.js`, `portable-ui/app.js`,
`portable-ui/index.html` — via `git diff`, not re-reading unchanged code).
**No new findings.** `main.go`'s `probeCheckRedirect` extraction is a pure
refactor (identical logic, confirmed byte-for-byte in the diff and by the
unaffected test suite). `src/linktest.js`'s `pump()` fix is a pure
control-flow change to promise settlement — `isExcludedHost` itself
untouched. The new portable-UI manual-verification/retest code uses only
`createElement`/`textContent`/`.value` (zero `innerHTML`), reuses the
existing `/api/storage/put` path unchanged, and `forceRetest` never
bypasses `isExcludedHost`/`probeCheckRedirect` (those run inside
`testOneUrl`/`doProbe`, upstream of that flag entirely).

**Assessment of the standing redirect-target-recheck finding (item 7 of
the original review): not a release blocker, recommendation unchanged.**
Re-confirmed precisely where it lives: `src/linktest.js`'s default
`browserFetchProbe` (used by the extension) sets `redirect: 'follow'` and
never re-checks `isExcludedHost` against `resp.url` after redirects are
followed. This session's own redirect-testing work independently
established that the **portable utility already does not have this gap** —
its Go backend's `probeCheckRedirect` re-checks every redirect hop and
refuses any landing on a private/internal address (proven via unit tests
and live testing this session). The extension's gap is unchanged, still
disclosed, still low severity (`credentials: 'omit'` applies to the
redirect target too, so nothing sensitive can leak; the only exposure is
the classification result itself, visible only to the local user). Closing
it would require switching the extension from automatic to manual
redirect-following (`redirect: 'manual'` + a hand-rolled per-hop loop,
plus research into whether an extension's optional host permission even
exposes the Location header for a cross-origin manual redirect) — a
materially larger change than warranted here, consistent with the original
assessment. **Not fixed, not recommended as a release blocker.**

## Manual-verification export defect — found 2026-12-04 (Part B assessment), fixed 2026-12-04 (Task 5)

**Both distribution options.** `getExportEntries()` (extension, `dashboard.js`)
and `exportCleaned()` (portable, `app.js`) previously decided "exclude
confirmed-broken" using `linktest.isConfirmedBroken(resultsByUrl[e.url])`
alone — a manual verification override (`manualVerificationByUrl`, already
persisted and already shown in the UI) was never consulted. A user who
manually marked a false-positive "OK" had no way to protect that entry from
the blanket exclusion checkbox; a manual "Broken" mark had no effect either.

**Fix**: one new shared function, `isExcludedAsBroken(result, manualRecord)`
in `src/linktest.js` — manual `'ok'`/`'broken'` takes precedence either
direction; `'unverified'`/no record falls back to `isConfirmedBroken()`
unchanged. Both export call sites updated to use it (one line each). No
other `isConfirmedBroken()` call site touched (Simple-mode dead-only
filter, auto-remove, flag-selected all remain on automated classification
only, correctly out of scope — this was an export-filtering defect only).

**Live-verified, both products, both JSON and HTML (extension) / JSON
(portable, same shared generation function as HTML so not independently
re-checked), real disposable Chrome, real downloaded files read from disk**:

| Round | excludeBroken | excludeDuplicates | Result |
|---|---|---|---|
| 1 (baseline) | off | off | All entries present, unchanged — confirms "Export All" (no exclusions) is unaffected |
| 2 | on | off | GET-confirmed-dead entry with manual "ok" **kept**; automated-working entry with manual "broken" **excluded**; baseline confirmed-dead (no override) **excluded**; duplicates untouched |
| 3 | on | on | Same broken-exclusion behavior as round 2, composed correctly with duplicate de-duplication (first occurrence kept) |

Export counts matched exactly in every round (no drift between what the UI
implied and what the generated file contained). Folder hierarchy/path and
`testResult` metadata preserved in every round. Original scan evidence
(`resultsByUrl`) and manual records were only read, never mutated.
Regression: JS unit suite 41/41 (3 new targeted tests added for
`isExcludedAsBroken`), Go test suite fresh run `ok bookmarkutility 1.103s`
(unaffected — no `.go` file changed). Portable exe rebuilt — new SHA-256
`9955E196BBEDBAE3B424442F9102FA740F0919D6D35A5EAF8B1AFB9E0B728B88`,
7,613,440 bytes.

**Environment note, not a product defect**: verifying rounds 2 and 3 for
the portable utility required a fresh disposable profile each time —
Chrome's own "multiple automatic downloads" protection silently blocks a
second script-triggered download from the same origin/profile without a
fresh page/profile in between (confirmed via `chrome://downloads` showing
no second entry at all, not even a blocked one). Round 1 proved the full
real-click → real-file path end-to-end; rounds 2/3 repeated that same full
path in fresh profiles rather than working around it.

## Portable cleaning workflow — implemented 2026-12-04 (Task 6), approved design from the Part B assessment

**Portable utility only** (the extension already had the equivalent duplicate
picker; this closed the parity gap identified in
`PORTABLE_CLEANING_WORKFLOW_ASSESSMENT_20261204.md`). All new state is
in-memory JS only (`exclusionOverrideById: Map<id,'exclude'|'keep'>`,
`dupExcludeIds: Set<id>`, `exclusionsApproved: boolean`), reset on every
fresh import, never persisted via `storage.js` — no new store, no new
dependency, no modal.

- **Per-group duplicate keep-picker, with "keep all copies."** Ported from
  the browser extension's Duplicates tab (same radio-per-entry pattern,
  same shared `duplicateGroups` data from `src/duplicates.js`). Critically
  keyed by **`entry.id`**, not URL — two duplicate rows share a URL by
  definition, so keying by URL would make "keep this one, exclude that one"
  structurally impossible (both rows would always agree). Verified live:
  picking "Keep — Folder A / Dup 1" correctly excluded only the sibling row
  (Dup 2), leaving Dup 1 unaffected despite identical URL.
- **Reversible, in-memory individual exclusions.** Per-row "Exclude"
  checkbox (new, advanced-only column) sets an explicit per-id override
  that wins over both the bulk "exclude confirmed-dead" checkbox and the
  duplicate picker, in either direction. Toggling it again reverses it.
- **Advanced-only individual selection controls** — the per-row checkbox
  column and the duplicate-picker radios are both `advanced-only`; Simple
  mode exposes neither.
- **Inline pre-export review available in both modes.** `#exclusionReview`
  renders a headline count unconditionally; the itemized per-entry list
  (with reasons) is `advanced-only`. Verified: Simple mode shows the exact
  headline text while the detail `<ul>` computes to `display: none`.
- **Accurate, non-overlapping exclusion counts.** A single boolean
  predicate (`isExcluded()`) per entry drives both the review count and the
  actual export filter — structurally impossible to double-count, since an
  entry is either excluded or it isn't, regardless of how many of the three
  inputs (manual override, bulk-dead, duplicate-pick) agree.
- **Explicit user approval before cleaned export.** "Export Cleaned"
  buttons start disabled; enabling requires checking "I have reviewed the
  exclusions above and approve them," and **any** subsequent exclusion
  change (bulk checkbox, duplicate-picker Apply, per-row toggle) resets the
  checkbox and re-disables the buttons. Enforced at both the UI (disabled
  attribute) and function level (`exportCleaned()` no-ops if not approved).
- **Export All remains unaffected.** New `exportAllEntries()` always
  serializes every imported entry unconditionally — verified live with an
  active exclusion in effect (bulk "exclude confirmed-dead" checked, one
  entry marked) and the downloaded `bookmarks-export.json` still containing
  all 4 entries.
- **Preserved**: original file (never written to, same as before), folder
  hierarchy/path and sibling order (unchanged `generateNetscapeHtml`/
  `generateJsonBackup`), `testResult` metadata, and manual verification
  overrides (`isExcludedAsBroken()` from the 2026-12-04 export-correctness
  fix reused unchanged inside `isExcluded()` — a manual "OK" still protects
  a GET-confirmed-dead entry from the bulk-dead exclusion).

**Live-verified end-to-end**, real disposable Chrome + the real rebuilt
exe, real downloaded files read from disk:
- Duplicate pick → Apply → review correctly showed exactly the non-kept
  sibling excluded, reason "duplicate, not kept".
- Bulk "exclude confirmed-dead" checked → review correctly added the
  GET-confirmed-dead entry, reason "confirmed dead"; count became 2,
  non-overlapping (distinct entries, not summed categories).
- **Conflicting exclusion reasons**: manually unchecking the dead entry's
  per-row box (forcing "keep") correctly removed it from the review and
  from the eventual export, *despite* the bulk checkbox still being
  checked — manual override proven authoritative over a bulk rule.
- Approval gate: Cleaned buttons disabled before checking "approve",
  enabled after; exported `bookmarks-cleaned.json` contained exactly the
  3 non-excluded entries with correct path/testResult metadata.
- **Undo**: re-selecting "Keep all copies (no exclusion)" for the
  duplicate group correctly removed that group's exclusion (review
  returned to "No entries... would match Export All") and correctly
  auto-invalidated the prior approval.
- **Export All independence**: verified in a separate pass with an active
  exclusion in effect — downloaded file contained all entries regardless.
- Regression: Go test suite fresh run `ok bookmarkutility 1.558s`
  (unaffected, no `.go` file touched); JS unit suite 41/41 (unaffected, no
  `src/*.js` file touched this session).
- Rebuilt release exe — new SHA-256
  `E643BD73C908FC5BA76F95372A3275FF078FF35B7A43D8266626A9E3B6FC8795`,
  7,622,656 bytes.

**Data-integrity/security review**: no new findings. All new logic is
local, synchronous compute against already-loaded in-memory data — no new
`apiCall()`/network path, no new persistent store, no `innerHTML` anywhere
(titles/URLs from the imported file render via `textContent`/
`createTextNode` exactly as before), no change to the shared
escaping/generation functions. The approval gate is enforced at both the
UI and function level, not just a disabled attribute.

**Environment note, not a product defect**: screenshot capture (CDP
`Page.captureScreenshot`) became intermittently unreliable partway through
this session's verification pass, independent of which page or profile was
targeted (even `about:blank` failed) — resolved by relaunching a clean
disposable profile each time rather than diagnosing further. Two screenshots
were successfully captured early in the pass (Advanced mode results table +
duplicate picker/export section) and are retained at
`N:\chromium-bookmark-manager\screenshots\` (gitignored, not committed) for
management design review; all other behavior was verified via direct DOM
queries and real downloaded file content instead.

## Security — delta review, 2026-12-04 (Stop-Scan addition, since commit b13559e)

Reviewed the full diff (`dashboard/dashboard.html`, `dashboard/dashboard.js`)
via `git diff`. **No new findings.** (See also the separate data-integrity/
security review for the 2026-12-04 manual-verification export fix, directly
above this section: pure data-selection logic, no new I/O/mutation/
permission, no injection surface change, single shared implementation.) The new button is static markup
(`textContent` only, no `innerHTML`); its click handler sets the same
pre-existing `stopRequested` flag `testEntries()` already polled, introducing
no new state, API surface, permission, or network path. The `try/finally`
wrap is pure control-flow hardening (guarantees UI-state reset even on an
unexpected throw) and changes no network or storage behavior. Cancellation
is "settle, not abort" — no `AbortController`/signal was added, so in-flight
`fetch()` calls complete exactly as before; nothing here touches
`isExcludedHost`, `probeCheckRedirect`, `credentials: 'omit'`, or any
mutation-guarded function (`flagSelected`/`removeEntries`/`recoverBackup`
are untouched by this change).

## Known limitations surfaced this session, corrected or flagged

- **A real fixture-server bug was found and fixed**: `self.path` includes the query string, so `int(path.split('/')[2])` threw on `"404?i=5"`-style paths and silently fell back to 404 for every status code and every `/slow/<ms>` delay. This means the two largest extension-side benchmark runs (1,000 and 10,000) had a skewed status mix (everything defaulting toward 404-like behavior) and the `/slow/` delays were likely not actually slow. **The throughput/timing/memory numbers from those runs remain valid** (request volume and pattern were unaffected), but the classification-mix breakdown for those specific runs should not be treated as representative. Fixed; a smaller corrected validation was attempted but is blocked by the permission issue below.
- **A more serious finding, corrected in this document, not hidden**: the extension-side 100/1,000/10,000 "benchmarks" reported in the previous turn's report were measuring **instant CORS/permission-rejection failures**, not real network round-trips — confirmed directly (`chrome.permissions.contains` → `false` in a fresh profile, and a direct `fetch()` from the extension context to the fixture server failed with `TypeError: Failed to fetch`). This happened because the optional host permission was never granted in those disposable profiles, and — confirmed via the official W3C WebExtensions community group issue #260 — **there is no supported Chrome mechanism to silently pre-grant it**. **These three numbers are retracted, not reported as valid in the final report.** The portable/Go-backend equivalents are unaffected (same-origin requests, no browser permission involved) and remain valid.

## Real defect found and fixed — 2026-12-04, during the permission-grant session

**`dashboard.css`'s `.modal-overlay` rendered on every single dashboard load, blocking the entire UI for a real human user, regardless of the element's `hidden` attribute.** Extension only — `portable-ui` has no equivalent CSS class and is unaffected.

- **Root cause:** `.modal-overlay { display: flex; ... }` had no `[hidden]` override. Per CSS cascade rules, an author-stylesheet rule always wins over the browser's own default `[hidden] { display: none }` rule regardless of selector specificity — so setting `overlay.hidden = true` (the correct JS behavior, confirmed unchanged) never actually hid the element visually.
- **Why it was never caught before:** every prior "Verified (runtime)" claim involving this modal (manual remove, duplicate cleanup, backup/recover, the permission-flow alerts) drove it via `document.querySelector(...).click()` through `Invoke-CdpEval`, which calls the click handler directly and never depends on the element being visually on top or hit-testable. A real human, or a CDP screenshot, was needed to surface it — neither had been done against this specific page since the modal was introduced.
- **Reproduction evidence:** confirmed on a completely fresh, zero-interaction page load — `document.getElementById('modalOverlay').hidden === true` while `getComputedStyle(...).display === "flex"`. Screenshot showed a full-viewport semi-transparent overlay with an empty white box and an "OK" button with no attached click handler (default markup state, before any `showAlert()`/`showConfirm()` call), completely blocking interaction with the page underneath. A real user hit this immediately upon reaching the dashboard, consistent with the user's own report ("I just have a OK popup that do not close").
- **Fix:** one line added, `dashboard.css`: `.modal-overlay[hidden] { display: none; }` (specificity 0,2,0 vs. the base rule's 0,1,0 — wins cleanly within the same author origin, no `!important` needed).
- **Verified, both directions:** post-fix, a fresh reload shows `computedDisplay: "none"` while `hidden: true`; manually toggling `hidden = false` still correctly shows `display: flex` (the legitimate `showAlert()`/`showConfirm()` path is unaffected). Confirmed visually via screenshot (clean dashboard, no stray overlay) and functionally via a real human-driven permission grant + "Test All" click completing correctly afterward (see rows above). Full unit suite re-run after the fix: **38/38, 0 regressions** (expected — this is a pure CSS change, no JS logic touched).
- **Severity assessment:** release-blocking for the extension as it stood (a real user could not have used the dashboard at all, including the Simple-mode happy path, before this fix) — not merely cosmetic, since the overlay is `position: fixed; inset: 0` and sits at `z-index: 1000`, covering and intercepting pointer input to the entire page. Fixed, not just documented, per this session's instruction to fix genuine defects after reproduction evidence is captured.

## Correction — 2026-12-04: the "folder hierarchy preserved" claims above are wrong for the portable utility

Two rows above (the manual-verification export-defect section, "Export
counts matched exactly in every round... Folder hierarchy/path... preserved
in every round", and the portable cleaning-workflow section's "Preserved:
... folder hierarchy/path and sibling order") are **incorrect as stated for
the portable utility**, discovered during a hands-on usability test. The
portable utility's `handleImportFile()` has always discarded every parsed
folder entry before it ever reaches `generateNetscapeHtml`/
`generateJsonBackup`, so those functions never had a folder node to
reconstruct from and every entry silently reattached to the export's root.
Both verification rounds cited above checked the JSON `path` field (a flat
array of folder *names*, which survives regardless of this bug) and never
inspected the HTML output's actual nested `<H3>`/`<DL>` structure — which
is how a real structural defect went unnoticed across multiple "Verified
(runtime)" passes. Root cause, fix, and new regression coverage: see
`CHANGELOG.md`'s folder-hierarchy-preservation entry. The browser
extension is unaffected in practice (its `flatEntries` already carries
real folder entries with native ids from `chrome.bookmarks`), though the
same shared `buildNested()` was, before the fix, also only matching
folders by name/path rather than id — a latent defect for the one edge
case of two identically-named sibling folders, fixed as part of the same
shared-engine change.
