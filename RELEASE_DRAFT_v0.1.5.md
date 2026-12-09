# Bookmark Utility v0.1.5

## Vietnamese localization

Both distributions now support English and Vietnamese:

- A new language selector (**System default / English / Tiếng Việt**) in
  the dashboard and portable UI header switches every in-app string — tabs,
  buttons, table headers, filters, status and manual-check labels,
  confirmations, modals, the folder tree, About dialog and donation footer.
- Defaults to your system/browser locale on first use; an explicit choice
  persists across restarts and is shared by the popup.
- Switching language while a scan is running or a row is mid-edit is
  deferred until that action finishes — never interrupts it or loses data.
- Sorting uses locale-aware comparison and dates use locale-aware
  formatting in both languages.
- Extension name/description shown in `chrome://extensions` is localized
  separately via `_locales/en` and `_locales/vi`, following Chrome's own
  per-browser-locale behavior.
- Internal status codes, IDs, URLs, folder/file names, HTTP methods and
  raw technical error text are never translated — only what's displayed.
- No new permissions, no network calls, no telemetry added.

Vietnamese strings are a source-informed draft — not yet independently
native-reviewed.

## Downloads

- `bookmark-utility-extension-v0.1.5.zip` — unpack and load unpacked, or
  wait for the Chrome Web Store update.
- `bookmark-utility-portable-v0.1.5.zip` — unzip, run
  `bookmarkutility.exe` directly, no installation.

See `CHANGELOG.md` for full version history.
