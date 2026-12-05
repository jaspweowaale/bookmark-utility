# Privacy Policy — Bookmark Utility

**Draft — not yet published anywhere.** Version 0.1.0. Written for both
distribution forms: the browser extension and the portable Windows utility.

## Summary

- No account, registration, or sign-in.
- No analytics, telemetry, crash reporting, or usage tracking.
- Nothing is ever sent to the developer (Holistic Data) or any third party
  server — there is no server; this tool has none.
- The only monetization is a single, visible, optional "Support on Ko-fi"
  link in the UI footer, opened only if you click it.

## Two different things this tool does — kept clearly separate

### 1. Local processing (nothing leaves your device)

- **Browser extension**: reads your bookmark tree (titles, URLs, folder
  structure) via the `bookmarks` permission. Duplicate-URL detection,
  folder-hierarchy handling, and import/export file parsing all run
  in-memory and in the browser's own local `IndexedDB` storage.
- **Portable utility**: reads a bookmark export file you choose from your
  own disk — never your browser's live profile. All processing (duplicate
  detection, import/export) happens in a local file next to the program.
- In both forms: nothing from this step is transmitted anywhere. There is
  no network call involved in reading, comparing, or exporting your
  bookmarks.

### 2. Outbound requests — link testing only

When you explicitly click "Test" / start a scan, the tool makes direct
HTTP(S) requests **from your own device** to the websites your bookmarks
point to, to check whether each link is reachable, redirected, or dead
(404/410 only, GET-confirmed).

- This is the **only** feature in the tool that makes outbound network
  requests, and it only runs when you start it.
- Requests go directly from your device to the destination site. They do
  not pass through any server operated by Holistic Data — none exists.
- Like any normal visit to a website, the destination site may log the
  request (your IP address, timestamp, user agent). This is an inherent
  property of making an HTTP request, not additional data collection by
  this tool.
- **Extension**: the `http://*/*` / `https://*/*` permission is optional
  and is only requested the first time you click Test — not granted at
  install.
- Before any request is sent: embedded URL credentials
  (`https://user:pass@host/...`) are stripped and never transmitted, and
  URLs matching common password-reset / magic-login / one-time-token
  patterns are skipped by default (heuristic, not exhaustive — see
  `README.md` known limitations).
- **Portable utility**: requests respect the `HTTP_PROXY` / `HTTPS_PROXY` /
  `NO_PROXY` environment variables if set on your machine.

## What is stored, and where

- Scan results, duplicate groups, backups, and flags are stored **locally
  only** — browser `IndexedDB` (extension) or a local data file next to
  the portable utility — for as long as you keep them. Delete them anytime
  by clearing the extension's storage or deleting the local data file.
- No copy of this data is kept anywhere else, by anyone.

## Third parties

None, with one exception: the optional "Support on Ko-fi" link in the UI
footer, which is only visited if you click it and is then subject to
Ko-fi's own privacy policy, not this one. No analytics SDK, advertising
network, or data broker is used anywhere in this tool.

## Changes to this policy

If this tool's data practices ever change, this document will be updated
and its version number revised accordingly.

## Contact

[placeholder — add a contact address before publishing]
