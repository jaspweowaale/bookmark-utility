# Changelog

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
