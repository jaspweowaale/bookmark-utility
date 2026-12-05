# Bookmark Utility v0.1.1 — public beta (DRAFT, not published)

**This is a local draft only.** Nothing has been pushed or uploaded for
this version yet. Content below is ready to use for the actual GitHub
Release once you give the go-ahead to publish.

## Summary

A small, local-only tool for finding duplicate bookmarks and dead links
(HTTP 404/410, GET-confirmed). Two distribution forms sharing one engine:
a Chromium browser extension and a self-contained Windows portable
utility. No backend, telemetry, analytics, or account of any kind.
License: MIT.

## What's new in v0.1.1

Manual acceptance testing of v0.1.0 surfaced three real issues, all fixed
and verified by actual reproduction (not just code review):

- **Stop Scan fixed.** It could appear to do nothing: once every
  in-flight request was genuinely hung, nothing ever re-checked whether
  stop had been requested, and nothing ever cancelled the request
  itself. Now a shared `AbortController` per scan actually cancels
  in-flight requests, with a short poll to catch the all-hung case.
  Already-completed results are preserved; anything still in flight at
  stop time is discarded, never recorded as a false failure.
- **Folder navigation fixed.** The browser's own invisible root bookmark
  node was rendering as a fake top-level "(untitled folder)" wrapping
  "Bookmarks bar"/"Other bookmarks". Fixed; genuine unnamed folders
  elsewhere are unaffected. Clicking a folder's name now selects *and*
  expands it; the arrow toggles expansion independently (larger click
  target).
- **Bookmark editing added**, both distributions, both UI modes: inline
  Title/URL editing with Save/Cancel, preserving identity and folder
  location. Scan status resets automatically when the URL changes.

Full history in `CHANGELOG.md`.

## Downloads and checksums (SHA-256)

| File | SHA-256 |
|---|---|
| `bookmark-utility-extension-v0.1.1.zip` | `FD502B17504B9D2A14748EA3A76C90EFC3485387A1213B8F3CB654D017C1E759` |
| `bookmark-utility-portable-v0.1.1.zip` | `C4646AD950574E65683BF6ED5A804D660DBB03BCFDE14C715C032F8E01DB39D9` |

Verify on Windows after download:
```powershell
Get-FileHash bookmark-utility-extension-v0.1.1.zip -Algorithm SHA256
Get-FileHash bookmark-utility-portable-v0.1.1.zip -Algorithm SHA256
```

## Installation

**Browser extension** (Chrome, Edge, Brave — see "Supported browsers" below):
1. Unzip `bookmark-utility-extension-v0.1.1.zip` to a folder.
2. Go to `chrome://extensions` (or `edge://extensions`), enable Developer
   mode, click "Load unpacked", select that folder.
3. Click the toolbar icon → "Open Dashboard".

**Portable utility** (Windows):
1. Unzip `bookmark-utility-portable-v0.1.1.zip` to a folder.
2. Run `bookmarkutility.exe`. It opens its UI in your default browser
   automatically. First, export your bookmarks from your browser's own
   "Export bookmarks" feature — the portable utility reads that exported
   file, never your browser's live profile directly.

## Supported browsers — current verification status

Unchanged from v0.1.0: portable utility live-verified under Chrome,
Edge, and Brave; extension live-verified as a loaded extension on
Chrome, Edge, and Brave. Vivaldi and Opera/Opera GX remain analysis-only.

## Known limitations

See `README.md` → "Known limitations" for the full list — unchanged this
release.

## License

MIT — see `LICENSE`.

## Privacy

See `PRIVACY_POLICY.md`. Contact: privacy@holisticdata.com.
