# Bookmark Utility v0.1.4

## Improved sortable column indicators

Every sortable column heading (Title, Folder, URL, Status, Manual check)
now shows small, permanently-visible stacked ▲▼ arrows instead of
swapping a single arrow in and out:

- **Inactive column:** both arrows shown muted grey.
- **Ascending:** only the ▲ arrow highlights.
- **Descending:** only the ▼ arrow highlights.
- Arrows are static markup, so header width and position never shift
  between states — no layout jump when sorting.
- Sort state is now also exposed via `aria-sort` (`none` / `ascending` /
  `descending`) on each header, for assistive technology.
- Verified in both light and dark mode, in both distributions.

Sorting behaviour, column names, and everything else is unchanged.

Applied identically to the Chrome/Edge extension and the portable
Windows app, since both share the same results-table markup and sort
logic.

## Downloads

- `bookmark-utility-extension-v0.1.4.zip` — unpack and load unpacked, or
  wait for the Chrome Web Store update.
- `bookmark-utility-portable-v0.1.4.zip` — unzip, run
  `bookmarkutility.exe` directly, no installation.

See `CHANGELOG.md` for full version history.
