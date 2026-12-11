# Manual QA checklist — live `chrome.bookmarks` path

Covers what isn't exercised by the pure-logic unit harness: real mutations
against the actual `chrome.bookmarks` API. **Never run this against your
real browser profile.** Use a disposable profile so nothing here can touch
your actual bookmarks.

**Update, 2026-12-03 — most of this is now automatable, some of it already
run.** See `tests/cft-driver.ps1` and `tests/AUTOMATED_EXTENSION_TESTING.md`.
Already verified by real automated runs this session, with evidence
recorded in `N:\plans\melodic-crunching-ritchie.md`: item 2 (read fidelity),
item 3 (duplicate detection), item 5 (flag → unflag round trip, including
the original defect — confirmed not reproducible). **Still genuinely
manual** because a `chrome.permissions.request()` grant was not solved this
session (narrow, specific gap, not a general block): item 4 (live link
testing against a real server, extension context specifically — the
optional `http(s)://*/*` host permission is gesture-gated and shows a
native Chrome bubble outside the page that headless CDP has no way to
interact with). Item 9 (resume-after-close, needs a real running scan) is
blocked by the same gap in the extension. Re-run anything below by hand
only where marked still-manual, or to double-check an automated result.

**Update, 2026-12-11 — `confirm()` dialog acceptance IS now solved** (was
previously listed as unsolved alongside the permission gap above; it is
a different, independent mechanism and does not need `chrome.permissions`
at all). Verified end-to-end against the portable distribution's real
`confirm()` on Delete Selected: open ONE persistent `Page`-domain-enabled
WebSocket connection, send the triggering click's `Runtime.evaluate`
WITHOUT waiting for its response (the dialog blocks the renderer, so that
response will not arrive until the dialog is answered), poll the same
connection for the `Page.javascriptDialogOpening` event, then send
`Page.handleJavaScriptDialog(accept:true)`. This resolves item 6
(remove/backup/recover) and item 7 (duplicate cleanup removal step) for
any confirm()-gated action in BOTH distributions — the mechanism is the
same browser API regardless of extension vs. portable context. See
`N:\.claude\memory\project_chromium_bookmark_manager_v102_stage5b_verification_20261211.md`
for a concrete reusable script example.

## Set up a disposable profile

```powershell
$profileDir = "$env:TEMP\bookmark-mgr-test-profile"
Remove-Item -Recurse -Force $profileDir -ErrorAction SilentlyContinue
& "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --user-data-dir="$profileDir" --no-first-run
```

This opens Edge with a brand-new, empty profile — no real bookmarks exist in
it until you create the scripted test set below.

## Build a small scripted bookmark tree

In the disposable profile, manually create (or import via `chrome://bookmarks`)
a small tree that exercises the interesting cases:

```
Bookmarks bar
  Folder A
    "Dup 1"   -> http://example.com/dup
    "Dead 1"  -> http://example.com/this-should-404  (point at something you control that 404s, or use the fixture server's /status/404)
  Folder B
    "Dup 2"   -> http://example.com/dup   (same URL as "Dup 1" — intentional duplicate)
  "Top bookmark" -> http://example.com/
Other bookmarks
  (empty folder — tests empty-folder handling)
```

Record the exact titles/URLs/folder names you used; you'll compare against
them after each step.

## Checklist

1. **Load unpacked** (`chrome://extensions`, Developer mode, Load unpacked →
   `N:\chromium-bookmark-manager`). Popup opens the dashboard tab.
2. **Read fidelity** — dashboard's folder tree and results table match the
   scripted tree exactly (titles, URLs, folder paths, counts in the header).
3. **Duplicate detection** — "Dup 1"/"Dup 2" appear together in the
   Duplicates tab, both locations shown, nothing auto-removed.
4. **Test All** — after granting host permission, all URLs get a status;
   `.../this-should-404` lands in "Not Found (404)" with method `GET` (i.e.
   GET-confirmed, not just a HEAD guess).
5. **Flag → unflag round trip** — select the confirmed-404 row, "Flag
   Confirmed-Broken Selected". Confirm in `chrome://bookmarks` that the title
   now has the `[404] ` prefix and nothing else changed (same URL, same
   parent folder, same position among siblings). Then "Unflag Selected" and
   confirm the title is back to the exact original string.
6. **Remove → backup → recover** — select the same row, "Remove Selected",
   confirm. Check `chrome://bookmarks`: the bookmark is gone, its siblings
   kept their relative order. Go to Backups tab, click "Recover" on the
   backup just created. Confirm: title, URL, and parent folder match the
   original; the bookmark's *position* among current siblings is correct on
   a best-effort basis. **Note the new bookmark has a different internal ID
   and `dateAdded` than the original** — this is expected (Chromium assigns
   both on creation) and is the documented limitation of recovery: it
   restores structural/functional equivalence, not byte-identical identity.
7. **Duplicate cleanup** — in the Duplicates tab, pick "Dup 1" as the one to
   keep, remove the rest. Confirm only "Dup 2" was removed and "Dup 1" is
   untouched.
8. **Hierarchy/order unchanged outside the operation under test** — after
   each of steps 5–7, diff the *rest* of the scripted tree (everything not
   directly touched by that step) against your original recording. It must
   be byte-identical: no folder moved, no sibling reordered, no other title
   changed.
9. **Resume after close** — start "Test All" on a tree with several URLs,
   close the dashboard tab mid-run, reopen it via the popup. Confirm URLs
   that already completed are not re-tested (their result/timestamp is
   unchanged) and only the remaining untested URLs get tested when you click
   Test All again.
10. **Import/export independence** — export the live tree as HTML, then as
    JSON. Import each exported file back via the Import panel; confirm the
    items land in the Review Workspace (not written to live bookmarks) and
    match titles/URLs/paths from the original export.
11. **Manual verification stays separate** — set a manual-check state on a
    row, then retest it (automated). Confirm the manual state persists
    unchanged while the automated status updates independently.

Record pass/fail per step with the date. Any FAIL blocks calling v0.1.0 done.

## Simple/Advanced mode checklist

Extends the checklist above. Run after loading the current build — the mode
split is implemented (see `N:\plans\melodic-crunching-ritchie.md`, "Mandatory
UX requirement" section → "Verification log" for what has already been
automated and how).

**Note on an earlier automated check that no longer applies:** a prior pass
this session proved, with real cross-process IndexedDB checks, that
`uiMode`/`autoRemoveEnabled` *persisted* correctly. That persistence design
was then superseded (see the plan doc's "Superseded" section) — mode and
auto-remove are no longer read from or written to storage at all. That
automated check is obsolete; items 12/14/16 below now test the opposite
property (never persisting) and need the real extension, since confirming
"this setting is NOT remembered" requires actually reopening the real
dashboard, not just re-reading `storage.js` in isolation.

**Already verified without a human:** the *identical-results-in-both-modes*
half of item 15/part-4 regression was proven by grepping every `uiMode`
reference in `dashboard.js` — none exist in the scan/classification path,
so both modes provably run the exact same test engine. All 8 `linktest.js`
classification categories were checked against `simplelabels.js` and
covered by passing unit tests (36/36). The synchronous-assignment
race-freedom argument for item 15 and 17 was verified by reading
`applyMode()`/the mode-toggle handler directly (no `await` between the
mode assignment and the auto-remove reset). None of this required loading
the real extension.

**Still require the human-interactive load-unpacked flow below —
genuinely not automatable in this environment:** everything that needs a
real `chrome.bookmarks` call or a real network request from inside the
loaded extension. Five independent CLI/CDP approaches across two browsers
(Edge and Chrome, headless and non-headless, with and without
`--disable-extensions-except`) were tried this session and all five failed
identically (each browser's own built-in extensions loaded; ours never
did) — this reconfirms, rather than assumes, the project's existing
`--load-extension` finding, and narrows the likely cause to recent
Chromium's anti-abuse restriction on command-line-loaded unpacked
extensions for profiles that have never had Developer Mode enabled via the
UI (see the plan doc for the recommended one-time fix). Bob's Mac has no
Chromium-based browser at all, so there's no alternate host either. The
items below are the ones that
specifically need a human to drive the actual UI:

12. **Every load starts in Simple mode, unconditionally** — load unpacked
    fresh: Simple is active (header button reads "Switch to Advanced
    Mode"; no Duplicates/Import-Export/Backups&Settings tabs; no
    checkbox/HTTP/Method/Time/Tested/Dup/Manual-check columns; no Test
    Selected/Retest Failed/Open-for-Manual-Check/Flag/Unflag/Remove
    buttons). Switch to Advanced, close the dashboard tab, reopen via the
    popup: **back in Simple** (mode is intentionally never remembered —
    this is a change from an earlier design; confirm it does NOT come back
    in Advanced).
13. **Simple mode scan** — pick "All folders" or a specific folder, click
    "Test All" or "Test Selected Folder". Results show only Title/Folder/
    URL/Status, with status text being one of Working, Redirected, Dead
    link — confirmed, Not checked / Not checked yet, or Could not verify —
    never a raw HTTP code. A GET-unconfirmed failure (e.g. a fixture 500 or
    a forced timeout) must display "Could not verify", never "Dead link —
    confirmed"; only the GET-confirmed 404/410 case may show "Dead link —
    confirmed". Toggle "Show dead links only" and confirm it filters to
    exactly the confirmed-dead row(s).
14. **Reopening/restarting always leaves auto-remove OFF** — in Advanced
    mode, enable "Automatically remove confirmed-broken bookmarks after
    testing" (checkbox ON). Close the dashboard tab and reopen via the
    popup (or close and relaunch the browser entirely against the same
    profile, to cover a true restart). Open the Backups & Settings tab:
    the checkbox must show **OFF** — not remembered, regardless of what it
    was set to before.
15. **Switching mode mid-scan does not interrupt or lose results** — start a
    scan in Simple mode, switch to Advanced while it's running: progress
    continues, no completed URL is retested, all results are visible in the
    Advanced table (with HTTP/Method/Time columns) as they land. Switch back
    to Simple: completed results still show, now in plain language.
16. **Switching to Simple resets auto-remove to OFF, not just hides it** —
    in Advanced mode, enable auto-remove. Switch to Simple mode, then back
    to Advanced **without reloading the page**. Open Backups & Settings:
    the checkbox must now show **OFF** — switching through Simple reset the
    value itself, it didn't just temporarily hide an still-ON setting.
    Separately: in Advanced mode, enable auto-remove and run a scan that
    includes a GET-confirmed dead link *without* switching modes — confirm
    it *does* actually remove the bookmark and create a backup (the
    positive case, so a blanket "never fires" bug wouldn't be mistaken for
    correct Simple-mode behavior).
17. **Auto-remove stops immediately on a mid-scan switch to Simple** — with
    auto-remove ON in Advanced mode, start a scan covering several dead
    links, and switch to Simple mode partway through. Confirm no bookmark
    completing *after* the switch is removed, even though the setting is
    still ON (bookmarks that already completed and were removed *before*
    the switch are expected to be gone).
18. **Advanced mode diagnostic detail** — in Advanced mode, trigger a
    connection failure (e.g. point a test bookmark at a port that refuses
    connections) and confirm the Status cell shows a short error-message/
    timeout line under the status, not just the bare classification.
19. **Advanced mode regression** — re-run checklist items 2–11 above with
    Advanced mode explicitly selected; all must still pass unchanged.

**Before doing any of the above by hand, try this one-time step first —
if it works, everything above can likely be automated for every future
session on this machine:** in a disposable `--user-data-dir` profile, open
`chrome://extensions`, manually flip "Developer mode" on once (don't need
to load the extension this way — just enable the toggle), then close the
browser. Report back whether a subsequent *scripted* headless launch with
`--load-extension=N:\chromium-bookmark-manager` against that same profile
directory now shows the extension in the CDP target list (ask for this to
be checked, or check via `http://127.0.0.1:<debug-port>/json` as done
elsewhere this session). If it works, items 12–19 (and all of 1–11) become
automatable going forward and this checklist's "human-interactive" framing
can be revisited.
