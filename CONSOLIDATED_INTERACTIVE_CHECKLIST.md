# Consolidated human-interactive checklist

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
