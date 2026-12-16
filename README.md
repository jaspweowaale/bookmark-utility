# Bookmark Utility

By **Holistic Data**. A small, local-only tool for finding **duplicate**
bookmarks and **dead** links (HTTP 404/410, GET-confirmed), available two
ways that share one JS engine (`src/`) and differ only in how they reach
the network/storage — see "Two ways to run this" below. No backend,
telemetry, analytics, or third-party services beyond the single optional
donation link in the UI footer. Nothing is modified until you explicitly
ask it to.

**Status: published.** Source is public on GitHub, the portable build and
extension package are available from the Holistic Data website, and the
Chrome Web Store listing is live/under review. This README covers usage,
not full release status — see `CHANGELOG.md` for the version history.

## Two ways to run this

1. **Browser add-on** (Chrome/Edge/Brave, Manifest V3) — install unpacked for
   now (not published to any store):
   1. `chrome://extensions` → enable Developer mode.
   2. Load unpacked → point at this folder.
   3. Click the toolbar icon → "Open Dashboard".
2. **Portable utility** (`bookmarkutility.exe`, Windows) — a self-contained
   Go-backed app that works on an exported bookmarks file instead of your
   browser's live store, so it needs no browser permission grant at all to
   test links over the real network. Run the exe directly; it opens its UI
   in your default browser automatically. See `BENCHMARKS.md` for measured
   size/performance and `tests/PORTABLE_SECURITY.md` for its security
   model (loopback-only, per-launch token, no persistent service).

Both share the same classification/duplicate/import-export rules in
`src/*.js` — see `FUNCTIONAL_VERIFICATION_MATRIX.md` for exactly what's
verified for each, and where they intentionally differ (the portable tool
has no live bookmark store to flag/remove/back up against).

## What it does

- Reads your bookmark tree read-only and never moves, reorders, or
  reorganizes folders/bookmarks on its own.
- Finds exact-URL duplicates and shows every location — never removes them
  automatically.
- Tests links: HEAD first, GET fallback, and **always re-checks 404/410 with
  a GET** before calling anything broken. Auth failures, timeouts, rate
  limits, and 5xx errors are never treated as confirmed-dead.
- Lets you flag confirmed-broken bookmarks with a reversible `[404]`/`[410]`
  title prefix, and remove them — individually, in bulk, or via an
  opt-in "auto-remove after test" setting that is **off by default**.
- Backs up before any removal and can recreate removed bookmarks (same
  title/URL/parent/position; Chromium assigns a new internal ID and creation
  time — this is structural recovery, not byte-identical restoration).
- Imports Netscape HTML or its own JSON backups into a separate review
  workspace — never written to your live bookmarks. Exports HTML or JSON,
  optionally excluding broken/duplicate entries.

## UI modes

The dashboard has two modes. **Simple is always the default: every fresh
load, every reopened dashboard, and every restart starts in Simple mode,
unconditionally — the selected mode is intentionally never remembered.**
Advanced always requires an explicit click in that session; nothing
auto-restores it.

- **Simple mode (default)** — scanning for dead links and reviewing results
  only. Pick "All folders" or a specific folder, click a scan button, see
  plain-language results: **Working**, **Redirected**, **Dead link —
  confirmed**, or **Could not verify**. Duplicate detection, flagging,
  removal, import/export, backup/recovery, and raw HTTP/diagnostic detail
  are hidden. **Never modifies or deletes bookmarks.** Auto-remove-after-
  test is reset to OFF — not just hidden, the setting itself — the instant
  Simple mode is entered (on load, or on switching into it), and switching
  to Advanced leaves it OFF; only an explicit checkbox click in Advanced
  turns it on for the rest of that session. The guard also lives at the
  actual point of mutation (`removeEntries()`, `flagSelected()`,
  `unflagSelected()` in `dashboard.js`) as a second, independent layer, not
  only on the reset or on button visibility.
- **Advanced mode (explicit opt-in)** — everything described in the rest of
  this document: duplicate detection, detailed per-result HTTP/method/
  timing columns plus any captured error/timeout detail, flagging, removal,
  auto-remove-after-test, import/export, and backup/recovery.

Both modes run the same testing engine and the same safety mechanisms
(GET-confirmation before "dead", backup-before-removal, etc.) — the mode
split is a view-layer setting only, not a second implementation. Switching
modes never interrupts an active scan or loses results, and the switch
itself is a synchronous assignment with no `await` in between, so no
in-flight scan result can observe a half-applied mode change.

"Could not verify" (Simple) / "Other Error" and "Connection Failed"
(Advanced) cover timeouts, sign-in requirements, rate limits, and temporary
server errors — these are never presented as a confirmed dead link in
either mode; only a GET-confirmed 404/410 is.

## Architecture

Vanilla JS/HTML/CSS, zero build step, zero npm dependencies. `dashboard.html`
loads `dashboard.js` as a native ES module, which imports the plain modules
under `src/`. No background service worker — the dashboard tab itself is
where testing runs (see the in-app notice: keep the tab open while testing;
closing it stops in-flight tests, but completed results are saved so a
reopened run resumes rather than restarting).

- `src/bookmarks.js` — read/flatten the bookmark tree, title flag/unflag,
  create/update/remove wrappers.
- `src/duplicates.js` — exact-URL duplicate grouping.
- `src/linktest.js` — the link-test engine. Only ever produces test results;
  never calls a bookmark-mutating API.
- `src/storage.js` — IndexedDB wrapper (results, backups, flags, a generic
  settings store, review workspace, manual verification — all separate
  stores). Intentionally *not* used for UI mode or auto-remove — both are
  in-memory only in `dashboard.js` and reset on every load, by design.
- `src/importexport.js` — Netscape HTML + JSON parse/generate, with output
  escaping via the browser's own HTML parser (no hand-rolled markup parsing,
  no script execution from imported content).
- `src/simplelabels.js` — pure plain-language status mapping for Simple
  mode. Reuses `linktest.isConfirmedBroken()` rather than re-deciding what
  counts as a dead link, so Simple and Advanced mode can never disagree on
  that point.
- `src/donation.js` — single source of truth for the optional support
  link(s) rendered in both UIs' footers.

The portable utility (`main.go`, `portable-ui/`) reuses every file above
unmodified via two narrow adapter points: `linktest.setHttpProbe()` and
`storage.setStorageBackend()` swap in a Go-backed HTTP probe and a
file-based storage backend respectively — zero duplicated classification,
duplicate-detection, or import/export logic between the two distribution
options.

## Permissions

`bookmarks` only, requested at install. `http://*/*` and `https://*/*` are
*optional* host permissions, requested only when you first click a Test
button — not granted up front.

## Testing

- `tests/harness.html` — dependency-free pure-logic unit tests (duplicates,
  flag/unflag round trip, import/export round trip + injection escaping,
  link-classification logic with a mocked `fetch`, and the Simple-mode
  status-label mapping — confirming timeouts/auth/rate-limits/5xx never map
  to "Dead link — confirmed"). Open it as a tab, no server needed.
- `tests/HTTP_FIXTURE_TESTS.md` — real-network tests against a Python stdlib
  fixture server on Bob's Mac (redirects, timeouts, HEAD/GET fallback,
  GET-confirmation of 404/410). Server is started on demand and stopped
  after each run.
- `tests/MANUAL_QA.md` — checklist for the live `chrome.bookmarks` mutation
  path, run only in a disposable browser profile, never your real one.

## Support

Both the add-on and the portable utility show one small, static footer
link ("Support on Ko-fi") — no pop-ups, reminders, tracking, or payment
processing code; it's a plain outbound link opened only if you click it.
Source: `src/donation.js`.

## Further documentation

`CHANGELOG.md` (history), `BENCHMARKS.md` (measured performance),
`FUNCTIONAL_VERIFICATION_MATRIX.md` (what's verified vs. implemented vs.
blocked, both distribution options), `tests/PORTABLE_SECURITY.md`
(portable backend security/lifecycle), `RELEASE_PLAN.md` / `WEBSITE_PLAN.md`
(distribution planning, nothing acted on), `CONSOLIDATED_INTERACTIVE_CHECKLIST.md`
(remaining human-only verification steps), `HANDOVER_20261203.md`
(current complete project state / session handover).

## Known limitations (v0.1.0)

- Duplicate detection is exact-URL match only; trailing slashes, query
  order, and fragments are treated as distinct URLs.
- Private/internal address exclusion runs at two layers: an initial
  hostname/IP text check on the original URL and each redirect target,
  **plus** DNS-resolution-level validation at dial time (`safeDialContext`
  in `main.go`, portable utility only) — every address a hostname actually
  resolves to is checked before connecting, closing the DNS-rebinding/
  time-of-check-to-time-of-use gap a text-only check can't catch. If a
  proxy is configured (`HTTP_PROXY`/`HTTPS_PROXY`), dialing defers to it
  entirely for that host — see `main.go`'s `safeDialContext` comment for
  the reasoning.
- No CSV export.
- "Open Selected for Manual Check" opens one tab per selection; the browser
  may throttle many simultaneous tab opens from one click.
- Scan behavior (concurrency, per-domain limit, timeout) is hardcoded, not
  user-configurable in either mode — documented as text in Advanced mode's
  Settings panel. Configurable scan settings are a potential future
  enhancement, not built.
- Advanced mode's "diagnostics" is limited to showing the error message/
  timeout flag already captured by the link-test engine next to a failed
  result — there is no separate log/console view.

## Support Development

If you find our utilities useful, you can support continued development
through Ko-fi. Contributions are entirely optional.

https://ko-fi.com/holisticdataprojects
