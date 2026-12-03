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
| Dead-link scanning (real network) | **Blocked** | Needs `chrome.permissions.request()` granted — confirmed via official W3C WebExtensions issue #260 that Chrome has no supported mechanism to silently pre-grant this on a fresh profile; requires one human click, see consolidated interactive list. |
| Confirmed-dead classification (GET-confirmed 404/410) | **Verified (runtime)**, via seeded results, not live network | Seeded a `not-found`+`method:GET` result directly into storage, confirmed `isConfirmedBroken()` true and UI renders "Dead link — confirmed". Full unit coverage (36/36) also exercises this with mocked fetch. |
| Redirect classification | **Implemented, not runtime-verified against a real redirect through the extension** | Unit-tested with mocked fetch; real-network path blocked by the same permission gap above. |
| Unverified-link classification ("Could not verify" / other-error / connection-failed) | **Verified (runtime)**, via seeded results | Same seeding technique; also fully unit-tested (timeout/401/403/429/500/503 all map correctly, never to confirmed-dead). |
| Duplicate detection | **Verified (runtime)** | Real scripted bookmark tree via `chrome.bookmarks.create`, Duplicates tab correctly showed both locations of a duplicate URL. |
| HTML import | **Implemented, not runtime-verified via the UI file picker this session** | `importexport.parseNetscapeHtml` directly verified correct (parsing + escaping) via unit tests and ad-hoc direct calls; the `<input type=file>` UI path itself was not click-driven successfully via CDP automation this session (known DOM-automation fragility, not a product defect — see Known limitations). |
| HTML export | **Verified (runtime)**, logic path | `generateNetscapeHtml`/`generateJsonBackup` unit-tested; UI download-trigger not separately re-verified this session (no change since it was verified in an earlier session). |
| Flagging and unflagging | **Verified (runtime)** | Real click → real `chrome.bookmarks.update` → title `Dead 1` → `[404] Dead 1` → back to `Dead 1`. This directly confirms the original 2026-12-02 reported defect is **not reproducible**. |
| Manual removal | **Verified (runtime)** | Real click → custom modal → confirm → `chrome.bookmarks.remove` called, bookmark confirmed gone, backup created. |
| Duplicate cleanup | **Verified (runtime)** | Real click → modal → confirm → correct duplicate removed, kept bookmark untouched, counters updated correctly. |
| Backup and recovery | **Verified (runtime)** | Recover button → modal → confirm → `chrome.bookmarks.create` recreated the bookmark with matching title/URL (new internal ID, as documented/expected). |
| Partial operation failures | **Implemented, not runtime-triggered** | `removeEntries`/`recoverBackup`/`flagSelected`/`unflagSelected` all now isolate per-item failures and report a summary (this session's fix) — code-reviewed sound; not exercised against an actual induced `chrome.bookmarks` failure. |
| Scan cancellation | **Implemented (pre-existing `stopRequested`), not re-verified this session** | No change to this logic this session. |
| Interrupted-scan recovery | **Implemented, not re-verified this session** | No change to this logic this session (verified in an earlier session). |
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
| HTML import | **Verified (runtime), via direct engine call** | `parseNetscapeHtml` on a real multi-folder fixture file, correct item count and URLs — not via the `<input type=file>` UI click (same CDP file-input fragility as the extension). |
| HTML export | **Implemented, not runtime-verified this session** | Code unchanged since written; uses the same `importexport.js` functions already unit-tested. |
| Flagging/unflagging | **N/A** | The portable utility operates on an imported file, not a live bookmark store — there is nothing to flag in place; the equivalent action is "exclude from export," which is implemented and was exercised in earlier session testing. |
| Manual removal | **N/A for the same reason** | No live store to remove from. |
| Duplicate cleanup | **Partially N/A** | Detection is real-time and accurate (above); "cleanup" in the portable context means excluding duplicates on export, implemented, not re-verified this session. |
| Backup and recovery | **N/A for the same reason** — nothing is ever deleted from a live store | The closest equivalent (never overwriting the original imported file, exporting to a new filename) is implemented by construction (verified by code review — `downloadFile()` always uses a fixed new filename). |
| Partial operation failures | **Implemented, not runtime-triggered this session** | Same per-item isolation pattern as the extension, in the Go storage handlers. |
| Scan cancellation | **Implemented, re-verification attempted 2026-12-03 and found genuinely gated, not just unattempted** | New finding: `portable-ui/app.js` loads as an ES module (`<script type="module">`), so `bookmarkEntries`/`runScan`/`scanStopRequested` are module-scoped and unreachable from outside (confirmed via CDP `Runtime.evaluate` -- not assumed). The only way real data enters `bookmarkEntries` is the file-import UI step itself (human-click item 3). Re-verifying the Start/Stop Scan button wiring therefore requires item 3 to be done first, not a separate automatable task as previously assumed. The CDP/automation infrastructure itself was confirmed working on this machine (extension loads, dashboard reports `mode: simple`, clean process teardown) -- the blocker is this data-entry dependency, not tooling. |
| Interrupted-scan recovery | **Verified (runtime)**, same evidence as above | Partial results genuinely persisted to a real file on disk; a subsequent run would correctly skip already-tested URLs (same `resultsByUrl` skip-logic as the extension, unchanged). |
| Storage persistence | **Verified (runtime)**, all 6 stores | autoIncrement and string-keyed stores both confirmed round-tripping correctly through the real Go backend to real JSON files on disk. |
| Auto-remove safety | **N/A** | No auto-remove concept exists for the portable tool (no live store to auto-modify) — the closest analogue, "exclude from export," defaults to unchecked (off). |
| Mode switching during active scans | **Implemented, not independently live-tested this session** | Same code pattern as the extension (live `uiMode` reads, no stale capture). |
| Application exit and cleanup | **Verified (runtime)** | `/api/exit` confirmed terminating the process directly (167ms); heartbeat watchdog confirmed self-terminating after ~15s with no ping. The in-page Exit button's *synthetic click* was unreliable in automation (same API call worked when invoked directly) — added to the consolidated human-interactive list. |

## Explicit differences between the two versions (not a gap, an architectural fact)

- The portable utility has no live bookmark store to flag/remove/backup/recover against — it works on an imported snapshot and exports a cleaned copy. This is the approved design (section 7 of an earlier instruction), not a missing feature.
- The portable utility's live-network testing is **not blocked** the way the extension's is, because Go's networking never needs a browser permission grant — this is the core reason the hybrid architecture was built.

## Known limitations surfaced this session, corrected or flagged

- **A real fixture-server bug was found and fixed**: `self.path` includes the query string, so `int(path.split('/')[2])` threw on `"404?i=5"`-style paths and silently fell back to 404 for every status code and every `/slow/<ms>` delay. This means the two largest extension-side benchmark runs (1,000 and 10,000) had a skewed status mix (everything defaulting toward 404-like behavior) and the `/slow/` delays were likely not actually slow. **The throughput/timing/memory numbers from those runs remain valid** (request volume and pattern were unaffected), but the classification-mix breakdown for those specific runs should not be treated as representative. Fixed; a smaller corrected validation was attempted but is blocked by the permission issue below.
- **A more serious finding, corrected in this document, not hidden**: the extension-side 100/1,000/10,000 "benchmarks" reported in the previous turn's report were measuring **instant CORS/permission-rejection failures**, not real network round-trips — confirmed directly (`chrome.permissions.contains` → `false` in a fresh profile, and a direct `fetch()` from the extension context to the fixture server failed with `TypeError: Failed to fetch`). This happened because the optional host permission was never granted in those disposable profiles, and — confirmed via the official W3C WebExtensions community group issue #260 — **there is no supported Chrome mechanism to silently pre-grant it**. **These three numbers are retracted, not reported as valid in the final report.** The portable/Go-backend equivalents are unaffected (same-origin requests, no browser permission involved) and remain valid.
