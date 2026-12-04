# Consolidated human-interactive checklist

## Resolved, 2026-12-04 — the one remaining item is done

The permission grant below was completed by a real human click in a
disposable branded-Chrome profile. `chrome.permissions.contains()` confirmed
`true` afterward; a real "Test All" click against 3 real `chrome.bookmarks`
entries produced correct live-network results (Working/Redirected/Dead-
confirmed, see `FUNCTIONAL_VERIFICATION_MATRIX.md`). While completing this,
a real, release-blocking CSS defect was found and fixed (the dashboard's
modal overlay rendered on every load regardless of its `hidden` attribute,
blocking the entire UI) — see that same doc's "Real defect found and fixed"
section. The steps below are preserved as a historical record of what was
done, not as an outstanding task.

## Reduced to one genuine human-only item, 2026-12-03

Of the four items originally listed here, three have since been resolved
by automation (not by weakening what was being tested):

- **Exit button click** — resolved. It isn't gesture-gated (it only calls
  `fetch('/api/exit', ...)`), so a plain `.click()` via `Runtime.evaluate`
  works correctly (same technique already used for Start/Stop Scan); the
  earlier "unreliable" finding was specific to *coordinate-based* synthetic
  clicks, not this button generally. See `FUNCTIONAL_VERIFICATION_MATRIX.md`.
- **File-import picker, both UIs** — resolved. The earlier "unreliable"
  finding was a real bug in how `DOM.setFileInputFiles` was being driven
  (domain-enablement/nodeIds must stay on one persistent CDP connection),
  not a platform limitation. Fixed in `tests/cft-driver.ps1`'s
  `Set-CdpFileInput`; verified against both the extension dashboard and the
  portable UI. See `tests/SCAN_CANCELLATION_TESTING.md`.
- **Scan cancellation re-verification** — resolved, and in the process
  surfaced and fixed a real defect (the Stop button could permanently hang
  the UI). See `FUNCTIONAL_VERIFICATION_MATRIX.md` and
  `tests/SCAN_CANCELLATION_TESTING.md`.

### The one item left — genuinely human-only, not an automation gap

**Grant the optional host permission once, in a disposable Chrome/Edge
profile, to unblock real-network extension-side testing.**

This is the one case confirmed to have no CDP-reachable surface at all: the
browser's native permission prompt is rendered outside the page's DOM (in
browser UI chrome, not the renderer), so no page-level `Input` or `DOM`
command can reach it. Confirmed via the W3C WebExtensions community group
issue #260 that no supported Chrome/Edge mechanism exists to grant it
silently either. This is a platform boundary, not unfinished automation
work -- not re-investigated further this round per instruction.

**Steps**, using a disposable profile (never your normal one):
```
"C:\Program Files\Google\Chrome\Application\chrome.exe" --user-data-dir="%TEMP%\bku_disposable_profile" --no-first-run
```
- Go to `chrome://extensions`, enable **Developer mode**, **Load unpacked**,
  select `N:\chromium-bookmark-manager`.
- Open the extension dashboard, trigger a scan action against at least one
  `http(s)://` bookmark (this calls `chrome.permissions.request()`).
- Click **Allow** on the native prompt Chrome shows.
- **Expected result:** the prompt disappears; a subsequent scan actually
  contacts the network (visibly takes real time) instead of failing
  instantly with a CORS/permission error. One-time per profile — persists
  for that profile's lifetime, needed again only in a *new* disposable
  profile.

Report back what you observed if it doesn't match the expected result —
that would be worth flagging as a genuine defect rather than assumed to be
another automation limitation.

## Separate matter: not a human-click item, a software-install authorization gate

**Live-test Brave, Vivaldi, Opera, Opera GX** by actually installing each
(not assumed from "Chromium-based") and loading the extension unpacked.
Not done — needs its own explicit approval to install that software, which
is a different kind of decision than anything above and hasn't been given.
Chrome and Edge were both already live-tested without needing this
approval (already installed).

None of the above is required before internal use or before any already-
approved local git commit; it is the specific gate for claiming full,
directly-observed (not code-reasoned, seeded, or now-automated) verification
before any public release.
