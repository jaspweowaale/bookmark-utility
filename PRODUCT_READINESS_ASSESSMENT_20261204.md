# Product Readiness Assessment — 4 December 2026

Checkpoint reviewed: `95d39ec` (branch `main`, confirmed live via `git log`
on Bob's authoritative copy). **Working-tree note:** `HANDOVER_20261203.md`
currently shows as locally modified (`M`) against this commit — not
re-committed as part of this assessment (no commit/push action was
authorized or taken; flagged under Blockers below, not fixed).

This is a desk review only — no code changes, no new test runs, no new
browser installs. It synthesizes `FUNCTIONAL_VERIFICATION_MATRIX.md`,
`CONSOLIDATED_INTERACTIVE_CHECKLIST.md`, `CHANGELOG.md`, `RELEASE_PLAN.md`,
`tests/PORTABLE_SECURITY.md`, and `HANDOVER_20261203.md` as of this
checkpoint. Browser compatibility expansion (Brave/Vivaldi/Opera/Opera GX)
is explicitly out of scope today per instruction — treated here as a known
open item, not re-assessed.

## 1–4, 6: Readiness matrix

| Area | Browser Extension | Portable Utility |
|---|---|---|
| Duplicate detection | Verified (runtime) | Verified (runtime) |
| Dead-link scan, real network | **Blocked** — needs one-time optional-host-permission grant (platform limit, not a defect) | Verified at scale (100/1k/10k) |
| Confirmed-dead (GET-confirmed 404/410) | Verified via seeded results + 36/36 unit | Verified live |
| Redirect classification | Implemented, unit-tested only — real-network path blocked by the same permission gap | Verified live (httpbin.org) + 10 mocked-transport unit tests |
| Manual verification flag / retest | Verified (pre-existing) | Verified, closed 2026-12-03 (was a real parity gap) |
| Import (HTML) | Verified via real file-input UI | Verified via real file-input UI + direct engine call |
| Export (HTML/JSON) | Verified, logic path only (UI trigger not re-checked this round, no change since last verified) | Implemented, not runtime-verified this round (code unchanged) |
| Flag/unflag | Verified (runtime) — 2026-12-02 defect **confirmed not reproducible** | N/A (no live store) |
| Manual removal | Verified (runtime) | N/A (no live store) |
| Duplicate cleanup | Verified (runtime) | Partially N/A — detection real-time, "cleanup" = export exclusion, not re-verified this round |
| Backup/recovery | Verified (runtime), real `chrome.bookmarks.create` round-trip | N/A by design (never deletes from a live store; always exports to a new filename) |
| Scan cancellation | Fixed at the shared-engine level (`src/linktest.js`); extension's own live re-verification still blocked by the permission gap | Verified live — real hang bug found and fixed 2026-12-03, 3-way verified |
| Partial-op failure isolation | Implemented, not runtime-triggered | Implemented, not runtime-triggered |
| Simple/Advanced mode | Verified (runtime); Simple never auto-restores; Advanced requires explicit click every load | Verified (runtime), same rule |
| Auto-remove safety | Verified — OFF by default, reset to OFF on entering Simple, guarded at the mutation point, not just UI visibility | N/A (no auto-remove concept; export-exclusion defaults off) |
| Mode-switch-during-scan safety | Verified by code review (live `uiMode` reads, no stale capture); not live-scanned this round | Implemented, not independently live-tested this round |
| App exit / lifecycle | N/A — no separate process (lives/dies with the tab) | Verified (runtime) — `/api/exit` + 15s heartbeat watchdog, both confirmed |
| Edge compatibility | Verified live, both options, real branded Edge | Verified live |
| Brave/Vivaldi/Opera/Opera GX | Not installed — needs separate install approval (deferred today) | Same |

**Genuine functional gaps vs. agreed spec (not optional polish):**
- None identified against the original spec items — the two closed-this-week
  gaps (portable manual-verification/retest parity, scan-cancellation hang)
  were the last known ones. Everything else is either verified or blocked
  by a platform boundary, not missing by omission.

**Known defects:**
- **Open, disclosed, low-severity, not fixed (by design decision):** the
  extension's `redirect: 'follow'` fetch path never re-checks
  `isExcludedHost` against the post-redirect URL. The portable backend does
  not have this gap (its Go `probeCheckRedirect` re-checks every hop).
  Re-assessed 2026-12-03: `credentials: 'omit'` applies to the redirect
  target too, so nothing sensitive can leak — only the classification result
  is affected, visible only to the local user. Fixing it requires manual
  redirect-following, judged a disproportionately larger change — stands as
  accepted risk, not a release blocker.
- **Resolved, confirmed not reproducible:** the 2026-12-02 "Flag
  Confirmed-Broken Selected does nothing" defect — live click-driven
  flag/unflag round-trip on real `chrome.bookmarks.update` worked correctly.
  The likely original cause (silent failure with no error handling) was
  independently fixed anyway, before the repro attempt.
- **Fixed this week:** portable utility's `src/linktest.js` scan-cancellation
  hang (Stop button could permanently freeze the UI, unrecoverable short of
  a reload) — shared-engine bug, fixed, regression-tested (38/38 unit),
  3-way live-verified.
- **IPv6 literal over-exclusion** (private-address filter over-blocks some
  IPv6 ranges) — disclosed, low severity, safe-direction (fails closed, not
  open), not fixed.

## 5. Simple vs. Advanced mode

Implemented identically in both products: Simple is always the default on
every load/reopen/restart (never persisted), shows only scan + plain-
language results, hides duplicate/flag/remove/import-export/backup
controls, and forces auto-remove-after-test to OFF both on load and on
re-entering Simple. Advanced requires an explicit click every session and
surfaces full functionality plus raw HTTP/Method/Time diagnostic columns.
Mutation-point guards (`uiMode === 'simple'` checked inside
`removeEntries`/`flagSelected`/`unflagSelected`, not just via hidden
buttons) are a second independent safety layer under the reset, verified by
code review. **No inconsistency found between the two products' Simple/
Advanced behavior** — same rule, same reset semantics, same guard pattern.

## 6. User-facing inconsistencies between the two products

These are documented as deliberate architectural facts, not gaps:
- Portable utility has no live bookmark store, so flag/remove/backup/
  recover don't exist there — the equivalent is "exclude from export."
  A user moving between the two products without reading the docs could
  reasonably expect feature parity here; this is the one place worth a
  one-line UI-level clarification (see recommended tasks) even though the
  underlying design decision itself is correct and already approved.
- Extension's real-network scanning requires one manual permission grant
  per profile; the portable utility never does. This is already explained
  in-product (Simple-mode button leads to the permission prompt) but is
  worth confirming the in-UI copy makes clear *why* the two differ, since
  it's a platform limitation rather than a missing feature in either
  product.

## 7. Backup, recovery, and accidental-change protection

- **Extension:** every destructive action (manual remove, duplicate
  cleanup) backs up first; "Recover" re-creates the bookmark via
  `chrome.bookmarks.create` (new internal ID, expected/documented) — all
  live-verified. Removal/recovery go through a custom DOM confirm modal
  (replacing native `confirm()`, both to fix an automation gap and to be
  more consistent UI), not a silent one-click action.
- **Portable utility:** nothing is ever deleted from a live store — original
  imported file is never overwritten; export always targets a new filename
  (verified by code review: `downloadFile()` uses a fixed new name). This is
  the correct portable-context equivalent of backup/recovery, not a gap.
- **Across both:** Simple mode cannot delete or modify a bookmark through
  any code path (guarded at the mutation point, not just the button),
  auto-remove defaults off and resets off on every Simple-mode entry. This
  is the primary protection against accidental bookmark changes and is
  verified, not just asserted.
- No gap identified here against the stated requirement.

## 8. Existing test infrastructure

- **Pure-logic unit suite** (`tests/harness.html` + `tests/unit/*.test.js`:
  `bookmarks`, `duplicates`, `importexport`, `linktest`, `simplelabels`):
  **38/38 passing** as of the scan-cancellation fix, mocked fetch, no
  network, runs in-browser via the harness.
- **Go unit suite** (`main_test.go`, 10 tests): mocked-transport
  redirect/loop/timeout/private-address logic for `probeCheckRedirect`, no
  network.
- **Live-browser driver** (`tests/cft-driver.ps1` + Chrome for Testing,
  `-BrowserPath` param added this week to reuse it against real Edge too):
  drives both products end-to-end via CDP — real file-input injection
  (`Set-CdpFileInput`, fixed this week), real clicks, real
  `chrome.bookmarks` calls. This is the infrastructure that produced nearly
  all of this week's "Verified (runtime)" rows.
- **Local HTTP fixture server** (`tests/fixtures/server.py`, runs on Bob's
  Mac only): used for portable-backend benchmarks and general dead-link
  testing; a real parsing bug (query-string handling) was found and fixed
  this week — confirmed not to invalidate throughput/memory numbers, only
  the classification-mix breakdown of the two largest runs.
- **Narrative docs that record what was actually run, not just a plan:**
  `tests/EDGE_COMPATIBILITY.md`, `tests/REDIRECT_TESTING.md`,
  `tests/SCAN_CANCELLATION_TESTING.md`, `tests/PORTABLE_SECURITY.md`,
  `tests/AUTOMATED_EXTENSION_TESTING.md`, `tests/MANUAL_QA.md`,
  `tests/HTTP_FIXTURE_TESTS.md`.
- **Coverage gap, stated plainly:** `storage.js`'s IndexedDB-backed helpers
  (`getResultsByUrl`, the new `getManualVerificationByUrl`) have no unit
  harness coverage — verified only via the live CDP driver against the real
  backend, consistent with this project's established approach for
  storage-layer behavior, not an oversight unique to this session.
- **This assessment did not re-run any of the above** — all figures above
  are as last recorded in `CHANGELOG.md`/the matrix, not re-executed today
  per the "don't repeat yesterday's testing without reason" instruction.

## Prioritized actionable development tasks

| # | Task | Problem it solves | Product(s) | Verifiable with existing infra? | Effort | Blocker or optional? |
|---|---|---|---|---|---|---|
| 1 | Commit or discard the pending `HANDOVER_20261203.md` working-tree change | Checkpoint `95d39ec` is not actually what's on disk right now — `git status` shows a dirty file | Both (doc only) | Yes — `git status` | Trivial | **Blocker for calling anything "at checkpoint 95d39ec"**, not a product blocker |
| 2 | Resolve the one remaining human-only step: grant the optional host permission once in a disposable profile | Unblocks real-network extension-side scanning/benchmarks and upgrades several "Blocked" rows in the matrix to "Verified" | Extension only | Partially — grant itself is human-only by platform design; everything after it is driver-automatable | Trivial (one click) | Blocker for calling extension-side real-network scanning release-verified |
| 3 | Add a one-line in-UI note explaining why flag/remove/backup exist in the extension but not the portable utility (and why permission-grant applies only to the extension) | Removes the one real user-facing inconsistency surfaced in §6 — currently only explained in docs, not in-product | Both (small UI text change) | Yes — CDP driver can confirm the string renders in each mode | Small | Optional — a polish item, not a missing capability |
| 4 | Re-verify extension HTML/JSON export via the real UI download trigger (currently "logic path only, not re-checked this round") | Closes the one export-side "implemented, not runtime-verified this session" row | Extension | Yes — existing CDP driver, same pattern as import | Small | Optional — logic is already unit-tested; this is upgrading verification depth, not fixing a known problem |
| 5 | Decide license (MIT recommended) and first-target store(s) | Both are named as genuinely open decisions in `RELEASE_PLAN.md`, blocking any public-distribution prep | Both | N/A — decision, not a test | Trivial (decision only) | Blocker for public release, not for continued local development |
| 6 | Draft the Brave/Vivaldi/Opera/Opera GX cross-browser execution plan (research retry, no installs) | Last item from yesterday's handover left genuinely unfinished (rate-limited, not declined) | Both | N/A — a planning doc | Small | Optional for now — explicitly deferred again today per instruction |
| 7 | Live-install and test Brave/Vivaldi/Opera/Opera GX | Closes the last unverified browser-compatibility claim (currently API-surface-analysis only) | Both | Yes, once installed — same `cft-driver.ps1` pattern already proven on Edge | Medium (needs install approval + per-browser pass) | Optional/pre-release gate — not needed for continued internal use |
| 8 | Obtain a verified PayPal link if a second donation option is wanted | `src/donation.js` has a ready `null` placeholder | Both | N/A | Trivial | Optional |

## Recommended next concrete task

**Task 1** first (it's a two-minute correctness issue: either commit the
handover-doc edit or revert it, so "checkpoint 95d39ec" is actually true on
disk) — then **Task 2**, the one-time permission grant, since it is the
single highest-leverage unblock on the whole matrix: it converts the
extension's last "Blocked" functional rows (real-network scanning, live
redirect classification, live scan-cancellation re-verification) to
"Verified," using infrastructure that already exists and needs no new
build. Both are small enough to do before any larger workstream (license
decision, cross-browser install) is worth starting.

## Blockers and uncertainties

- **Working-tree is not clean at the claimed checkpoint** — `HANDOVER_20261203.md`
  shows modified against `95d39ec` on Bob's authoritative copy. Not acted on
  (no commit made) pending direction, since committing wasn't explicitly
  authorized today and the diff wasn't reviewed line-by-line as part of this
  pass.
- **No new uncertainty surfaced beyond what's already disclosed** in the
  matrix/changelog — this review did not find any undocumented gap. The one
  judgment call worth surfacing: the redirect-recheck limitation (extension
  only) has been assessed twice now as "not a blocker" — this assessment
  concurs with that call but flags it here explicitly in case the standard
  for release changes.
- Cross-browser compatibility (item 7 above) remains genuinely untested
  beyond Chrome/Edge, by instruction, unchanged from yesterday.

---
*Assessment only — no application code changed, no new browser installs, no
new test infrastructure built, no tests re-run. Stopping here per
instruction for management review.*

## Addendum — 2026-12-04, Task 2 (gap closure)

Both recommended next tasks from this assessment were completed in a
follow-on session the same day:

1. **Working-tree discrepancy resolved.** The uncommitted
   `HANDOVER_20261203.md` change was inspected (`git diff`), confirmed
   legitimate (an end-of-day closeout section matching `CHANGELOG.md`/
   `FUNCTIONAL_VERIFICATION_MATRIX.md` and the commits it describes), and
   committed separately as a documentation-only change (`c9d9dac`).
2. **One-time permission grant completed**, unblocking the extension's
   real-network scanning. While doing this, a real, release-blocking
   defect was found (the dashboard's modal overlay rendered on every load
   regardless of its `hidden` attribute, blocking the whole UI for a real
   human user) and fixed (`dashboard.css`, one added rule). Full detail,
   reproduction evidence, and the now-live-verified scan results:
   `FUNCTIONAL_VERIFICATION_MATRIX.md`'s "Real defect found and fixed"
   section and `CHANGELOG.md`'s 2026-12-04 entry.

This closes the two blockers this assessment identified. See the git log
and those two documents for current state; this file is left as originally
written above, as a point-in-time snapshot.
