# Consolidated human-interactive checklist

## Ready-to-run steps for items 1–3, this machine (DESKTOP-QHKHTCH), 2026-12-03

Only items 1–3 below are "the three outstanding human-click tests" —
everything automatable without you has now been done (mocked + live
redirect tests, environment setup, etc.). **Item 4 (installing
Brave/Vivaldi/Opera/Opera GX) is deliberately separate and not included
here** — that needs its own explicit approval to install that software,
which hasn't been given.

All three use a **disposable Chrome profile**, never your normal one.
Easiest way: open a Command Prompt and run
```
"C:\Program Files\Google\Chrome\Application\chrome.exe" --user-data-dir="%TEMP%\bku_disposable_profile" --no-first-run
```
This opens a throwaway Chrome window backed by a brand-new profile folder
under your temp directory — your real bookmarks/history/extensions are
never touched by it. Close it and delete that folder when you're done if
you want to tidy up (not required — it's already outside anything tracked).

**1. Grant the optional host permission (unblocks real-network extension testing).**
   - In the disposable window, go to `chrome://extensions`, enable
     **Developer mode** (top right), click **Load unpacked**, select
     `N:\chromium-bookmark-manager`.
   - Open the extension (its icon, or `dashboard/dashboard.html` from the
     extensions page), switch to **Advanced** mode if needed, and trigger a
     scan action (e.g. "Test All" / "Start Scan") against at least one
     `http(s)://` bookmark.
   - Chrome will show a native permission prompt naming the site(s). Click
     **Allow**.
   - **Expected result:** the prompt disappears; a subsequent scan actually
     contacts the network (visibly takes real time, not instant) instead of
     failing immediately with a CORS/permission error. This is one-time per
     profile — once granted, it persists for that disposable profile's
     lifetime (but a *new* disposable profile next time will need it again,
     by design).

**2. Click the portable utility's in-page "Exit Application" button.**
   - From a Command Prompt: `set BKU_NO_AUTOOPEN=1` then run
     `N:\chromium-bookmark-manager\bookmarkutility.exe` (this stops it from
     opening in your real default browser). It prints a URL like
     `http://127.0.0.1:PORT/`.
   - Paste that exact URL into the disposable Chrome window from above.
   - Click **Exit Application** in the page.
   - **Expected result:** the page shows the app has exited; the
     `bookmarkutility.exe` process disappears from Task Manager within
     about a second. (The underlying `/api/exit` call itself is already
     independently verified working in ~170ms when invoked directly — this
     click only confirms the button's own wiring to that call.)

**3. Drive the file-import picker with a real file, in both UIs.**
   - *Extension:* in the same disposable profile/extension, click
     **Import**, and in the OS file-picker dialog choose a real bookmarks
     export (Netscape HTML or the app's own JSON backup format).
   - *Portable:* with `bookmarkutility.exe` running (step 2, before you
     exit it) and its page open in the disposable profile, click **Import**
     there too and pick a file the same way.
   - **Expected result, both:** the displayed bookmark/item count matches
     the file's actual contents, and the imported entries appear in the
     list. (The underlying parsing logic is already independently verified
     correct via unit tests on real fixture files — this only confirms the
     UI's file-picker step itself.)

Report back which of the three you completed and what you observed — if
anything doesn't match "Expected result" above, that's worth flagging as a
possible real defect rather than assumed to be another automation
limitation.


Everything below genuinely requires a human action in a real browser/UI —
each one was hit during automated testing and could not be driven further
by CDP/script without either weakening a production control or fighting
a known-unreliable automation primitive (native dialogs, synthetic
clicks on certain elements, file-input pickers). Collected into one list
per instruction, instead of raised one at a time. None of these block
the functional/security conclusions already reached by other means
(seeded results, direct engine calls, code tracing) — they would upgrade
specific items from "implemented" or "indirectly verified" to "directly
verified live."

1. **Grant the optional host permission once, in a disposable Chrome/Edge
   profile, to unblock real-network extension-side testing.**
   Load the unpacked extension in a throwaway profile, click "Test All"
   (or trigger any action that calls `chrome.permissions.request()`),
   and click **Allow** on the native permission prompt. Confirmed via
   the W3C WebExtensions community group issue #260 that no supported
   Chrome/Edge mechanism exists to grant this silently — it must be a
   real click. Once granted, it persists for that profile's lifetime, so
   this is a one-time action, not a per-test-run one. Without it: real
   large-scale extension-side network benchmarks and a live (not seeded)
   confirmed-dead/redirect classification test cannot be obtained.

2. **Click the portable utility's in-page "Exit Application" button
   directly, once, as a human.** The underlying `/api/exit` call is
   independently verified working (process terminates, 167ms, 0
   residual processes) when invoked directly; the button's synthetic
   (coordinate-based) CDP click was unreliable multiple times this
   session, consistent with similar synthetic-click flakiness seen
   elsewhere, not a suspected defect in the button's own wiring. A
   single real click would confirm the UI-to-API wiring end-to-end.

3. **Drive the `<input type="file">` import picker in both UIs with a
   real file selection**, for both the browser add-on and the portable
   utility. The underlying parsing logic (`parseNetscapeHtml`/JSON
   import) is independently verified correct via direct engine calls on
   real fixture files; CDP's `DOM.setFileInputFiles` approach proved
   unreliable this session (same recurring issue as earlier sessions).
   A real file-picker interaction would confirm the UI step itself, not
   just the logic behind it.

4. **Live-test Brave, Vivaldi, Opera, Opera GX** by actually installing
   each (not assumed from "Chromium-based") and loading the extension
   unpacked, per the explicit instruction not to claim support merely
   from shared engine lineage. Not done this session — would require
   approval to install new software per the standing autonomy rules,
   and is flagged here rather than silently skipped or assumed to pass.
   Chrome and Edge were both live-tested without needing this approval
   (already installed).

None of these are required before internal use or before the already-
approved local git commit of this round's work; they are the specific
gate for claiming full, directly-observed (not code-reasoned or seeded)
verification before any public release.
