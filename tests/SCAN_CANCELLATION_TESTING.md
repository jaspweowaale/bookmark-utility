# Scan-cancellation testing — methodology, defect found, and fix (2026-12-03)

## The blocker this resolves

A prior session concluded the portable UI's scan-cancellation re-verification
was gated by the file-import step, because `portable-ui/app.js`'s state
(`bookmarkEntries`, `runScan`, `scanStopRequested`) is module-scoped
(`<script type="module">`) and unreachable from outside via
`Runtime.evaluate`. That premise is correct, but the conclusion that this
makes the test un-automatable was wrong: the fix is to drive the *real*
`<input type="file">` the same way a human would, via CDP's
`DOM.setFileInputFiles` -- not to reach into the module's internals, and not
to add any production-code test hook.

## Why `DOM.setFileInputFiles` had been written off as "unreliable"

The actual bug: `DOM.getDocument`, `DOM.querySelector`, and
`DOM.setFileInputFiles` must run on **one persistent WebSocket connection** --
domain-enablement and `nodeId`s do not carry over to a new connection.
`tests/cft-driver.ps1`'s `Invoke-CdpRaw` opens a fresh connection *per call*
(by design, documented at its definition), so a naive implementation
splitting these calls across separate `Invoke-CdpRaw` calls fails with
`"Could not find node with given id"` -- reproduced directly before writing
the fix, not assumed. `Set-CdpFileInput` (new, in `cft-driver.ps1`) runs the
whole sequence on one persistent connection, the same pattern
`Dismiss-CdpDialogPersistent` already established for the identical class of
problem. Confirmed working for both the portable UI (`#importFile`, 10/10
fixture entries) and the extension dashboard (`#importFile`, all 4 entries
of `sample-bookmarks.html` into the review workspace) -- this was previously
assumed extension-specific DOM-automation fragility; it was actually a
driver bug, not a platform limitation.

## Test setup

`tests/fixtures/scan-cancel-fixture.html`: 10 bookmarks pointing at
`https://httpbin.org/delay/3?u=1..10` (genuinely public, not a LAN/private
address -- the earlier redirect-testing work already established that a
LAN fixture server cannot be used for this: `src/linktest.js`'s own
`isExcludedHost` skips any private-looking original URL synchronously,
before any network call at all, which was independently reproduced here
too -- all 10 LAN-fixture URLs completed in under a second with
`classification: 'skipped', skipReason: 'private-or-internal'`, not real
network activity, before the fixture was switched to a public target).
`runLinkTests`'s `perDomainLimit` default (2) applies since all 10 share one
hostname, giving a predictable 2-in-flight window to cancel against.

Sequence, via `cft-driver.ps1` (disposable CfT profile, `Start-BkuBackend`):
real `DOM.setFileInputFiles` on `#importFile` → real `.click()` on
`#btnScan` → real `.click()` on `#btnStopScan` while 2 requests are still
in flight → wait → inspect only `#progress`/`#resultsBody`/element
`.hidden`/`.disabled` via the DOM (never module state) → `.click()`
`#btnScan` again to restart.

## The defect found, and the fix

In `src/linktest.js`'s `runLinkTests`, `pump()` begins with
`if (stopped) return;`. Each in-flight request's own `.finally()` callback
calls `pump()` again when it completes. Once `stopped` was set true (by the
`shouldStop()` branch, correctly, while 2 requests were still active), every
subsequent `pump()` call -- including the ones from those 2 requests
finishing -- hit that top guard and returned immediately, **never reaching
the `active === 0` resolve check**. The returned promise therefore never
settled if anything was active at the moment stop was detected, so
`runScan()`'s `await` never returned, and its `finally` block (which resets
`scanActive`, hides `#btnStopScan`, re-enables `#btnScan`) never ran.
Reproduced live: polled the UI every second for 20 seconds after clicking
Stop -- `#btnStopScan` stayed visible and `#btnScan` stayed disabled the
entire time, long after the 2 in-flight requests had actually completed.
This also explained why a restart click was silently swallowed: `runScan()`'s
first line is `if (scanActive) return;`.

**Fix** (`src/linktest.js`, ~5 lines): when `pump()` is called while
`stopped` is already true, it now still checks `active === 0` and resolves
if so, instead of unconditionally returning.

## Verification

1. **Deterministic regression tests**, `tests/unit/linktest.test.js` (new):
   mocked `fetch` with an artificial delay so `shouldStop` can become true
   while requests are genuinely in flight -- exactly the bug scenario, no
   network, no browser automation, bounded (500ms timeout race). Full suite
   now **38/38 passing** (was 36), run via a real Chromium tab
   (`tests/harness.html`) served over a bounded local HTTP listener (not
   `file://`, which silently fails to load the nested ES module graph in
   this environment -- confirmed by testing, not assumed).
2. **The exact live UI sequence, post-fix and post-rebuild** (the portable
   exe embeds `src/*.js` via `go:embed` at build time -- rebuilding was
   required before the fix took effect in the exe; the first post-fix
   attempt, run against the stale pre-fix binary, reproduced the identical
   hang, which is what caught this): stop correctly halted further
   dispatch (2 of 8 then-remaining completed, matching `perDomainLimit=2`),
   `#btnStopScan` correctly hid, `#btnScan` correctly re-enabled.
3. **Restart**: resumed with exactly the correct remaining count (6, after
   an earlier partial run's 2 + this run's 2 were already persisted) and
   completed fully (6/6) -- the skip-by-`resultsByUrl` logic was never
   affected by this bug (it lives entirely in each request's own
   `.finally()`, which always ran; only the *overall* promise's settlement
   was broken).

## Integrity checks (separate from the functional result)

- Fixture file re-hashed after the full test sequence; the import code path
  (`file.text()` only, confirmed by reading `handleImportFile`) has no
  write capability regardless.
- Real Chrome (`C:\Program Files\Google\Chrome\Application\chrome.exe`)
  process set compared before/after: unaffected by this testing (CfT runs
  as a separate binary with its own disposable `--user-data-dir`, by
  construction never touching the real profile); the minor PID churn
  observed is the user's own unrelated, ongoing use of their browser, not
  anything this testing did.
- `bookmark-utility-data/` (the portable backend's data dir, written next
  to whichever exe path launches it) was produced in the shared
  `N:\chromium-bookmark-manager\` tree each time `Start-BkuBackend`'s
  default path was used, and removed after each run -- worth knowing for
  any future session using this wrapper repeatedly: its default exe path is
  the shared N: copy, not a scratch copy, so the data directory needs
  cleanup after use just like any other test artifact.
