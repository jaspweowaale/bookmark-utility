# Bookmark Utility v0.1.0 — public beta (DRAFT, not published)

**This is a local draft only.** No GitHub repo is public, no release has
been created anywhere, nothing has been uploaded. Content below is ready
to paste into a GitHub Release once the repo is made public (separate,
explicit approval, not given yet).

## Summary

A small, local-only tool for finding duplicate bookmarks and dead links
(HTTP 404/410, GET-confirmed). Two distribution forms sharing one engine:
a Chromium browser extension and a self-contained Windows portable
utility. No backend, telemetry, analytics, or account of any kind.
License: MIT.

## What's new in v0.1.0

First public beta. Highlights from this release cycle: selection-and-
action cleaning workflow (Export Selected / Delete Selected / Undo),
folder-hierarchy-preserving import/export, duplicate detection, a dead-
link scanner with HEAD→GET confirmation, and layered network-safety
protections (embedded-credential stripping, DNS-resolution-level
private-address validation, sensitive-URL heuristics, proxy support).
Full history in `CHANGELOG.md`.

## Downloads and checksums (SHA-256)

| File | SHA-256 |
|---|---|
| `bookmark-utility-extension-v0.1.0.zip` | `35BA0A7F643C70714588546F9618E72398556694D8D64D3777205BD49151D3DB` |
| `bookmark-utility-portable-v0.1.0.zip` | `0F41289772D20BB0A8ADB33C0214B430C6B3C6D56011FF95FEEE2E790797F7F4` |

Verify on Windows after download:
```powershell
Get-FileHash bookmark-utility-extension-v0.1.0.zip -Algorithm SHA256
Get-FileHash bookmark-utility-portable-v0.1.0.zip -Algorithm SHA256
```

## Installation

**Browser extension** (Chrome, Edge, Brave — see "Supported browsers" below):
1. Unzip `bookmark-utility-extension-v0.1.0.zip` to a folder.
2. Go to `chrome://extensions` (or `edge://extensions`), enable Developer
   mode, click "Load unpacked", select that folder.
3. Click the toolbar icon → "Open Dashboard".

**Portable utility** (Windows):
1. Unzip `bookmark-utility-portable-v0.1.0.zip` to a folder.
2. Run `bookmarkutility.exe`. It opens its UI in your default browser
   automatically. First, export your bookmarks from your browser's own
   "Export bookmarks" feature — the portable utility reads that exported
   file, never your browser's live profile directly.

## Supported browsers — current verification status

Per source/API analysis (`manifest_version: 3`, `chrome.bookmarks`,
`fetch`, `indexedDB`, `DOMParser` only — no documented divergence across
Chromium/Blink browsers), the extension is expected to work unmodified on
Chrome, Edge, Brave, Vivaldi, and Opera/Opera GX. Actual verification
status differs by distribution form and is not uniform across all six:

- **Portable utility** (runs its own local web UI in whichever browser
  opens it): live-verified under real **Chrome, Edge, and Brave**.
- **Browser extension** (loaded via `chrome://extensions`/`brave://extensions`):
  live-verified as a *loaded extension* on **Chrome, Edge, and Brave**.
  Brave honored `--load-extension` (unlike branded Chrome/Edge 136+, which
  silently ignore it when launched from a script) — extension loaded in a
  disposable profile, dashboard rendered correctly, `chrome.bookmarks`
  reachable, zero console errors. Vivaldi and Opera/Opera GX remain
  analysis-only, not installed, not live-tested (separate approval needed
  to install them).

## Known limitations

See `README.md` → "Known limitations (v0.1.0)" for the full list
(exact-URL-only duplicate matching, scan settings not user-configurable,
etc.) — unchanged this release.

## License

MIT — see `LICENSE`.

## Privacy

See `PRIVACY_POLICY.md`. Contact: privacy@holisticdata.com (Epik free
registrar-level forwarding — receive-only, no hosting package needed).
