# Bookmark Utility v1.0.2

**Status: PUBLISHED 2026-12-11.** GitHub release live at
`https://github.com/jaspweowaale/bookmark-utility/releases/tag/v1.0.2`;
website updated; Chrome Web Store v1.0.2 submitted and `PENDING_REVIEW`
(v0.1.5 stays live until Google approves). See `RELEASE_PLAN.md`'s
2026-12-11 update for full verification detail. The content below is
kept as the source copy actually used for the release notes/website/CWS
listing updates, not re-drafted after the fact.

## Release notes (GitHub release body)

A simpler interface and an interactive Analytics workspace, built on top
of the geography/categories work from the last release.

- **Simpler, less cluttered interface.** Every statistic you see
  (Bookmarks, Folders, Working, Confirmed Dead, Skipped, Unique URLs,
  Duplicate Groups, Extra Copies) is now clickable and opens exactly that
  collection — no separate "Show Dead Links Only" / "Show Duplicates Only"
  checkboxes needed. Clicking a stat or a folder never selects anything;
  selecting and filtering stay fully independent, same as individual
  checkboxes always have been.
- **One Scan button that knows what you mean.** It now reads "Scan All,"
  "Scan Folder," "Scan Selected," or "Scan Group" depending on what's
  active, with a tooltip stating the exact scope and count — no more
  separate Retest buttons to hunt for, and every scan now does a fresh
  check instead of silently skipping bookmarks it already has results for.
- **Analytics is its own workspace**, not a section you scroll past below
  your bookmarks — a dedicated tab with Overview, Domains, Geography
  (interactive world map), and Categories.
- Everything from the last release is unchanged: duplicate detection, dead
  link checking, folder management, copy/backup/export, manual
  verification, sorting, the full Public Suffix List, English/Vietnamese
  support, light/dark themes.

## Downloads

- `bookmark-utility-extension-v1.0.2.zip` — unpack and load unpacked, or
  wait for the Chrome Web Store update.
- `bookmark-utility-portable-v1.0.2.zip` — unzip, run
  `bookmarkutility.exe` directly, no installation.

See `CHANGELOG.md` for full version history.

---

## Holistic Data product-page copy (draft — for the existing
`holisticdata.com/bookmark-utility/` page, not deployed)

Suggested changes to the existing page, keeping its structure intact:

- Update the version number in both download links to `v1.0.2` and point
  them at the new release assets (GitHub release `v1.0.2`, once tagged).
- Add one line under the feature list: "A dedicated Analytics view shows
  duplicate/dead-link breakdowns, domain distribution, and an interactive
  world map of where your bookmarks come from."
- Swap any screenshot depicting the old inline-Analytics or checkbox-based
  filtering layout for one of the newly captured images in
  `dist\store-assets\` (same images prepared for the Chrome Web Store;
  reuse rather than a separate capture, since both show the real app).
- No other page content needs to change — the "fully local, no telemetry"
  claims and MIT-license/GitHub-repository facts are unaffected.

## Chrome Web Store listing (draft addendum — see
`dist\store-assets\cws-listing-draft.md` for the full existing draft)

Add to the detailed description, after the existing feature bullets:

> **New in 1.0.2:** a simpler interface — every statistic is clickable,
> one Scan button adapts to what you're working on (all bookmarks, the
> current folder, or your selection), and Analytics is now its own tab
> with an interactive world map of where your bookmarks come from.

Screenshots to swap in the Developer Dashboard's Store listing tab (manual
step, no public API for listing content): the eight images refreshed this
session at `dist\store-assets\{simple,advanced,duplicates,
folder-management}-{light,dark}.png`, replacing the pre-redesign set.

## GitHub release checklist (for when authorized)

1. Tag `v1.0.2` on the commit that includes this session's changes.
2. Create the GitHub release using the "Release notes" text above.
3. Attach `dist\bookmark-utility-extension-v1.0.2.zip` and
   `dist\bookmark-utility-portable-v1.0.2.zip` (hashes in `RELEASE_PLAN.md`).
4. Then: website product-page update, CWS submission (`upload` +
   `publish` via `cws_release.py`), per `CLAUDE.md`'s seven-things
   checklist — each a separate authorized step, not bundled into this one.
