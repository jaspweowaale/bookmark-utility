# Automated testing against the real extension (chrome.bookmarks)

This covers the **second** tier of testing — exercising the real
`chrome.bookmarks` API through the loaded extension, not just the
pure-logic unit harness (`tests/harness.html`, which needs none of this).

## Why this exists

Branded Google Chrome and Microsoft Edge, from version 137 onward, silently
ignore the `--load-extension` command-line flag when launched from a
script — an upstream anti-abuse change, not a bug in this project or this
machine. Confirmed directly this session: `chrome.developerPrivate.getExtensionsInfo()`
returns an empty list for a scripted branded-Chrome launch with
`--load-extension`, but correctly lists this extension as `ENABLED` for
the same launch using **Chrome for Testing** (CfT) — Google's own build
intended for exactly this kind of automation, which still honors the flag.

## One-time setup (already done on this machine, 2026-12-03)

Chrome for Testing is a portable, non-admin, zip-extracted build — not a
system installer, no registry changes.

```powershell
$dest = Join-Path $env:USERPROFILE 'ChromeForTesting'
New-Item -ItemType Directory -Force -Path $dest
Invoke-WebRequest -Uri 'https://storage.googleapis.com/chrome-for-testing-public/<version>/win64/chrome-win64.zip' -OutFile "$dest\chrome-win64.zip"
Expand-Archive -Path "$dest\chrome-win64.zip" -DestinationPath $dest -Force
Remove-Item "$dest\chrome-win64.zip" -Force
```

Current version info and download URLs:
`https://googlechromelabs.github.io/chrome-for-testing/last-known-good-versions-with-downloads.json`

Installed at: `$env:USERPROFILE\ChromeForTesting\chrome-win64\chrome.exe`
(resolved dynamically as `$script:CftPath` in `cft-driver.ps1` — never a
hardcoded username. Update the subpath there if reinstalled elsewhere or
upgraded).

## Using the driver

`tests/cft-driver.ps1` is a dot-sourceable PowerShell module with no
external dependencies (pure .NET `ClientWebSocket` + `Start-Process`, no
Node/Playwright/Puppeteer). Dot-source it, then:

```powershell
. N:\chromium-bookmark-manager\tests\cft-driver.ps1

$session = Start-CftSession -ProfileDir "$env:TEMP\my-test-profile" -Port 9500 -ExtensionPath 'N:\chromium-bookmark-manager'
$extId = Get-ExtensionId -Session $session
Navigate-Cdp -Session $session -Url "chrome-extension://$extId/dashboard/dashboard.html"

Invoke-CdpEval -Session $session -Expression "document.body.dataset.mode"   # reads rendered DOM/JS state
Invoke-CdpRealClick -Session $session -Selector '#modeToggle'               # genuine user-gesture click (not .click())

Stop-CftSession -Session $session
```

Key functions:
- `Start-CftSession` — launches CfT with an explicit disposable
  `-ProfileDir` (**never** a real Chrome profile) and `--load-extension`.
- `Get-ExtensionId` — navigates to `chrome://extensions/` and queries
  `chrome.developerPrivate.getExtensionsInfo()` (works even though that
  page is Shadow-DOM-based and un-dumpable via `--dump-dom`).
- `Navigate-Cdp` — `Page.navigate` to any URL, including
  `chrome-extension://<id>/...` pages.
- `Invoke-CdpEval` — `Runtime.evaluate` on the page, `awaitPromise: true`
  by default. Can call `chrome.bookmarks.*` directly, or even
  `await import('../src/storage.js')` to seed/read IndexedDB state without
  touching the UI at all.
- `Invoke-CdpRealClick` — dispatches a genuine `Input.dispatchMouseEvent`
  at an element's center. **Required**, not optional, for anything gated
  on a real user gesture (e.g. `chrome.permissions.request()`) —
  JS `element.click()` does not carry trusted user-activation.
- `Dismiss-CdpDialog` — best-effort `Page.handleJavaScriptDialog(accept:true)`.
  Worked reliably for the plain `alert()` case; see "Known limitation"
  below for `confirm()`.

## A technique worth knowing: seeding results without real network calls

`src/linktest.js`'s HEAD→GET→classify logic is already exhaustively
covered by mocked-fetch unit tests. For testing flag/unflag/remove/backup/
recovery/duplicate-detection against **real** `chrome.bookmarks`, you
don't need a real network fetch at all — seed a result directly:

```powershell
Invoke-CdpEval -Session $session -Expression @'
new Promise(async (resolve) => {
  const storage = await import('../src/storage.js');
  await storage.results.put({ url: 'http://example.com/x', classification: 'not-found', method: 'GET', httpStatus: 404, timestamp: new Date().toISOString() });
  resolve('SEEDED');
})
'@
```
Then reload the dashboard page so `init()` picks it up.

## A real gotcha: bookmark writes need a few seconds before killing the browser

Chrome batches bookmark-store writes to disk with a short internal delay.
Killing the CfT process (`Stop-CftSession`) immediately after a
`chrome.bookmarks.create`/`update`/`remove` call can lose that write —
confirmed directly (a `0`-bookmark re-read after an abrupt kill that had
shown `4` bookmarks moments before). **Wait at least 2–3 seconds after any
bookmark mutation before killing the process** if you need it to survive a
restart. Within a single continuous session this doesn't matter at all —
only relevant when deliberately testing cross-restart behavior.

## Resolved: `confirm()`/`alert()` dialogs — fixed at the architecture level

**This section originally documented a CDP dialog-automation gap. That gap
no longer exists** — `dashboard.js` replaced every native `confirm()`/
`alert()` call with a custom DOM modal (`showAlert()`/`showConfirm()`,
backed by `#modalOverlay`/`#modalOk`/`#modalCancel` in `dashboard.html`),
specifically because native-dialog automation proved unreliable. A custom
modal is a normal DOM element, so a plain `document.querySelector(...).click()`
via `Invoke-CdpEval` dismisses/confirms it — no `Page.handleJavaScriptDialog`,
no dialog-event race, no WebSocket-disconnect risk. Verified end-to-end
against the real extension: manual remove → backup → recover, and
duplicate cleanup, both now work via real `chrome.bookmarks` calls through
this driver. `Invoke-CdpRealClick` (coordinate-based synthetic click) was
tried first for these and proved flaky (same issue noted below for the
permission button); plain `.click()` via `Invoke-CdpEval` is the reliable
choice for anything that isn't gated on a trusted user gesture.

## Remaining limitation: `chrome.permissions.request()` for live network testing

Not resolved by the modal fix above — this is a **native browser permission
prompt**, not application UI, so it can't be replaced with a custom
element. A genuine `Input.dispatchMouseEvent` click on the Test button does
not result in the permission being granted in a disposable Chrome for
Testing profile; `chrome.permissions.contains()` confirmed `false`
afterward, and a direct `fetch()` from the extension context then fails
with `TypeError: Failed to fetch`. Confirmed via the W3C WebExtensions
community group issue #260 that no supported Chrome/Edge mechanism exists
to silently pre-grant an optional host permission on a fresh profile — this
is a platform-level gap, not a defect in this driver or the extension. A
one-time real human click granting this permission in a disposable profile
is the only way around it (see `CONSOLIDATED_INTERACTIVE_CHECKLIST.md`,
item 1); once granted, it persists for that profile's lifetime. The
HEAD→GET→classify logic itself has full unit-test coverage with mocked
`fetch` (`tests/unit/linktest.test.js`), so this gap is specifically about
the permission UI, not the testing logic — and the **portable backend**
(Go, same-origin, no browser permission involved) is unaffected and was
used for all real large-scale network benchmarking instead (see
`BENCHMARKS.md`).

## Cleanup

Always clean up by command line match, never by guessing a PID, so the
user's own real Chrome/Edge sessions are never touched:

```powershell
Get-CimInstance Win32_Process -Filter "Name = 'chrome.exe'" |
  Where-Object { $_.CommandLine -match 'ChromeForTesting' } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
```

Disposable profile directories live under `$env:TEMP\...` and are safe to
delete any time no session is using them; they are never read by the
user's real browsers.
