# Portable cleaning-workflow assessment — 4 December 2026 (Part B)

**Assessment and design only — nothing in this document has been
implemented.** Checkpoint: `4411cad`, working tree clean. Target workflow
assessed: *Import → scan → identify dead links and duplicates → mark
unwanted entries → review proposed exclusions → export cleaned file.*

## 1. Which steps already exist

| Workflow step | Status |
|---|---|
| Import bookmark file | **Exists, works.** `importexport.parseNetscapeHtml`/`parseJsonBackup` (shared `src/importexport.js`), driven via `handleImportFile()` in `portable-ui/app.js`. Uses `DOMParser`, never executes imported markup/scripts, never writes back to the source file (read via `file.text()` only — no write-back API even exists in this context). |
| Scan | **Exists, works**, including the Simple-mode Stop Scan fix from Part A. Shared `src/linktest.js` engine, HEAD→GET fallback, GET-confirmed 404/410. |
| Identify dead links | **Exists, works, and already satisfies the "never auto-confirm uncertain results" constraint.** `isConfirmedBroken()` returns true **only** for GET-confirmed `not-found`/`gone` — timeouts (`connection-failed`), auth/rate-limit/5xx (`other-error`), and private/internal skips (`skipped`) are never eligible, confirmed by existing unit tests (`simpleStatus: timeout, auth, rate-limit, and 5xx all say "Could not verify", never dead`). **Nothing to change here** — this design constraint is already met by the current engine, not something Part B needs to add. |
| Identify duplicates | **Exists, works, but with a real gap** — see §7 below. `findDuplicates()` (shared `src/duplicates.js`) groups by exact URL match; `portable-ui`'s Duplicates section only **lists** groups read-only. |
| Mark unwanted entries | **Partially exists, wrong shape for this workflow.** The only "marking" today is the blanket `exportExcludeBroken`/`exportExcludeDuplicates` checkboxes, evaluated once at export-click time — category-wide, not per-entry, not reviewable beforehand. `manualVerification` (Unverified/OK/Broken, per-entry, already persisted) exists but is **not consulted** by export filtering at all (see §2). |
| Review proposed exclusions | **Does not exist.** No preview step shows what the two checkboxes will actually drop before the file downloads. |
| Export cleaned file | **Exists, works, preserves hierarchy/order/metadata, never overwrites the original** — see §4–§5. |

## 2. Do existing data structures support temporary flags or exclusions?

Partially, and one real correctness gap was found:

- `storage.manualVerification` (shared `src/storage.js`, `{url, state, verifiedAt}`, state ∈ `unverified|ok|broken`) is **already wired up in the portable UI** (per-row select, added in an earlier session) and already persists correctly. This is the natural existing structure for "human verdict overrides automated classification."
- **Real gap, not previously documented**: `exportCleaned()` in `portable-ui/app.js` only checks `linktest.isConfirmedBroken(resultsByUrl[e.url])` — it **never reads `manualVerificationByUrl`**. A user who manually marks a false-positive "OK" today has no way to protect that entry from the blanket "Exclude confirmed-dead" checkbox; conversely, a manual "Broken" mark has no effect on what gets excluded. The identical pattern exists in the **extension's** `getExportEntries()` (`dashboard.js`), so this is a cross-cutting characteristic of both products, not portable-specific.
- Nothing here requires **new persistent storage** — `manualVerification` already exists and already persists. What's missing is a **temporary, in-memory, per-entry exclusion flag** (a plain `Set<url>`, not stored via `storage.js` at all) to drive "mark unwanted" / "review" / "export" — see §8.

## 3. Can exclusions be reversed before export?

Today: trivially yes, but only at **category granularity** — unchecking a checkbox before clicking Export "reverses" the whole category, not an individual entry. There is no way today to say "exclude this duplicate but not that one" or "exclude this specific confirmed-dead entry but not the others." An in-memory, per-entry exclusion set (§8) would make this genuinely reversible per-item, with zero risk of permanence since nothing is written anywhere until the explicit Export click — satisfying *"Exclusion must not mean immediate permanent deletion"* and *"Users must explicitly approve what is excluded"* directly.

## 4. Does export preserve folder hierarchy, ordering, and supported metadata?

**Yes, already, for both formats** (shared `src/importexport.js`, unchanged by anything in Task 3/4):

- HTML export (`generateNetscapeHtml`): rebuilds a nested `<DL>` tree from each entry's `.path` (ancestor folder titles), walking entries in their original array order — sibling order survives because `buildNested()`/`parseNetscapeHtml()` are both depth-first, pre-order. Confirmed by the existing unit test `parseNetscapeHtml: nested folder structure is preserved` and the round-trip test `HTML export/import: round trips plain title/url/folder path`.
- JSON export (`generateJsonBackup`): flat list retaining `title`/`url`/`path`/`dateAdded`, plus an attached `testResult` per entry.
- **Supported metadata** is whatever the Netscape HTML format itself carries (title, URL, `ADD_DATE`) — nothing is lost relative to the source format; there is no favicon/tag/note data to preserve because the format never had any.

> **Correction — 2026-12-04, written during the Simple Mode usability-correction
> pass, after a real hands-on test.** The paragraph above is **wrong for the
> portable utility** and should not be relied on. It was based on reading
> `generateNetscapeHtml`/`parseNetscapeHtml` and the two unit tests in
> isolation — both of which genuinely do support hierarchy reconstruction
> **when given folder entries** — without checking what `portable-ui/app.js`'s
> `handleImportFile()` actually does with the parser's output. That line
> (present since before this document was written) discards every folder
> entry at import time (`items.filter((it) => it.url)`), so `buildNested()`
> never receives one and every bookmark silently reattaches to the export's
> root regardless of its original folder. The cited unit tests still pass
> because they hand-construct entries that *do* include folder objects
> directly, so they never exercised the portable app's real import path —
> they proved the engine function *can* preserve hierarchy, not that the
> product *does*. Not fixed when discovered; tracked as a release-blocking
> data-integrity defect and corrected separately. See `CHANGELOG.md`'s
> "Simple Mode usability correction" and "folder hierarchy preservation
> correction" entries for the full account and the fix.

## 5. Is the original input file protected from accidental overwrite?

**Yes, structurally, not just by convention.** `downloadFile()` always triggers a new browser download with a fixed filename (`bookmarks-cleaned.html`/`.json`), and the import path only ever calls `file.text()` on the user-selected `<input type="file">` — there is no API available in this context that could write back to the originally-selected file even if the code tried to. This was already true before Part B and needs no change.

## 6. Could existing export functionality support both original and cleaned exports?

**Yes, with no new logic** — `exportCleaned()`/`getExportEntries()`-style filtering already takes boolean flags; calling the same function with every exclusion flag off already produces a faithful "export everything, unfiltered" output. The only thing missing is **making that an explicit, clearly-labeled choice** in the UI (e.g., "Export all entries" vs. "Export with exclusions applied") rather than something a user achieves only by happening to leave both checkboxes unchecked. This is a labeling/wiring change, not a new code path.

## 7. Can existing extension functionality or concepts be reused?

Yes, and one of them closes a real, previously undocumented gap:

- **The extension's "Duplicates" tab already implements the agreed spec correctly; the portable utility does not, and this is a genuine gap, not an optional improvement.** The original plan (`N:\plans\melodic-crunching-ritchie.md`, item 2) states duplicates are "never auto-removed — user manually picks which copy(ies) to keep, per group." `dashboard.js`'s `renderDuplicates()` (lines 592–649) does exactly this: one radio button per entry in a group ("Keep — folder / title"), a per-group "Remove all except kept" button. The portable utility's equivalent section only lists groups as plain text with no interactive choice at all, and `exportCleaned()`'s dedup logic unconditionally keeps "first occurrence" — nobody chooses. **This directly contradicts the original agreed requirement** and should be the highest-priority item below.
- **The exact same `duplicateGroups` shape** (`{url, entries: [{id, title, path, url}, ...]}`) is already produced by the same shared `findDuplicates()` for both products — the extension's radio-button UI pattern is portable almost unchanged; only the final action differs (extension: call `removeEntries()` against live `chrome.bookmarks`; portable: populate the proposed in-memory exclusion set instead, since there is nothing live to remove from).
- **The custom modal pattern** (`showAlert`/`showConfirm`, replacing native dialogs for CDP-testability) could be reused for a final "Export with N exclusions applied?" confirmation — **with one caveat**: `portable-ui/style.css` has no `.modal-overlay` class today, so this pattern isn't present in the portable UI yet. If adopted, the `[hidden]` CSS override found and fixed in the extension's `dashboard.css` on 2026-12-04 (`.modal-overlay[hidden] { display: none; }`) must be included **from the start**, not discovered the same way again.
- **`manualVerification`** is already fully reusable as-is (§2) — just needs to actually be read by the export filter.

## 8. Minimum required changes for a complete cleaning workflow (design, not implemented)

In priority order:

1. **Per-group "pick which copy to keep" UI for duplicates** (closes the genuine spec gap in §7). Reuse the extension's exact radio-button-per-entry pattern against the same `duplicateGroups` data. Action populates the exclusion set below (does not touch `bookmarkEntries` or any live store — there isn't one).
2. **An in-memory, per-entry exclusion set** (`excludedUrls = new Set()`, module-scoped in `app.js`, never persisted via `storage.js` — satisfies "no unnecessary persistent storage"). Populated by: (a) the duplicate-picker above, (b) a per-row "Exclude" checkbox for confirmed-dead entries (Advanced mode only, consistent with "keep Simple mode simple"), (c) the existing blanket checkboxes repurposed as bulk-select helpers that add/remove matching entries from this same set rather than filtering independently at export time.
3. **A small, always-visible "Review exclusions" summary** above the Export buttons — "N entries currently excluded" with an expandable list (title/URL/reason: dead vs. duplicate vs. manual) and a per-item "un-exclude" click. No modal needed for the review itself; keeps state changes visible immediately, minimizing new UI states.
4. **`exportCleaned()`/`getExportEntries()` changed to filter by the exclusion set** instead of independently re-deriving "excludeBroken"/"excludeDuplicates" each time — the existing function signature barely changes (same inputs conceptually, one source of truth instead of two).
5. **Make "export everything, no exclusions" an explicit, separately labeled action** (§6) — copy/wiring only.
6. **(Lower priority, correctness fix, not new scope)** Have the bulk "exclude confirmed-dead" helper respect `manualVerificationByUrl` overrides (an entry manually marked "OK" should never be auto-added to the exclusion set by the bulk helper; one marked "Broken" should be eligible even if not automatically GET-confirmed). This closes the §2 gap for the portable utility; whether to also fix the identical pattern in the extension is a separate decision, out of scope here.

Explicitly **not** proposed: byte-identical export (already correctly out of scope — recreation/re-serialization is "structural equivalence," consistent with how bookmark *recovery* is already described elsewhere in this project); a dedicated "review workspace" IndexedDB store distinct from the current imported-entries list (unnecessary — the entire portable session already behaves as the spec's "review workspace" by construction, since nothing is ever written back to a live store); pause/resume (not asked for, and scan already has this via existing partial-result persistence).

## 9. Proposed interface changes (description, not mockup code)

- **Duplicates section** (`step-duplicates`, currently read-only): add one radio group per duplicate group plus a "Mark duplicates for exclusion" button per group, matching the extension's existing copy/interaction style.
- **Results table** (Advanced mode only): one new `advanced-only` column, a checkbox reflecting exclusion-set membership for confirmed-dead rows, toggle updates the set immediately.
- **Export section**: replace the two blanket checkboxes with (a) the always-visible exclusion summary from §8.3, and (b) two clearly distinct buttons/labels — "Export all entries" vs. "Export with N exclusions applied."
- **Simple mode**: unchanged in spirit — no per-entry controls, no exclusion review panel exposed; the existing "Show dead links only" filter and the plain Export buttons (already visible in Simple mode today, per the current markup) remain the full Simple-mode surface.

## 10. Risks, limitations, and relative effort

| Item | Risk if skipped | Effort |
|---|---|---|
| Duplicate keep-picker | Keeps a real, spec-contradicting gap in place; "keep first" can silently discard the copy a user actually wanted (e.g., one in a more meaningfully-named folder) | Small–Medium (UI is a near-direct port of existing extension code; wiring to the exclusion set instead of a live-store removal is simpler than the extension's version, since no backup/recover/live-mutation safety plumbing is needed at all) |
| In-memory exclusion set + review panel | Without it, "mark unwanted" and "review before export" stay unsatisfied as explicit steps | Small–Medium |
| Respecting `manualVerification` in export filtering | Silent, hard-to-notice bug: a manually-corrected false positive can still get excluded, or a manually-flagged entry won't be | Small |
| Explicit "export all" labeling | Low risk either way — purely a discoverability/clarity gap today, not a correctness one | Trivial |
| Reusing the modal pattern for exclusion review | If adopted without the `[hidden]` CSS fix applied from the start, repeats the exact defect found and fixed in the extension on 2026-12-04 | N/A if the inline-summary design in §8.3 is used instead (recommended, avoids this risk entirely by not introducing a modal) |

No architectural change, new dependency, new runtime, or new persistent store is required for any of the above — everything reuses `src/duplicates.js`, `src/importexport.js`, `src/storage.js`'s existing `manualVerification` store, and UI patterns already proven in the extension.

## 11. Explicitly not assessed / out of scope this pass

Per instruction: no implementation was done for anything in §8–§9. Store/licensing/distribution/cross-browser items remain deferred, unaffected by this assessment. This document does not re-verify the already-verified import/scan/export mechanics (§1's "Exists, works" rows) beyond what was needed to answer the specific questions asked.
