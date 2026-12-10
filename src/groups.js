// Reusable group-membership primitives shared by both distributions. Stage 2
// uses this for "Unique URLs" stat navigation and the shared clipboard
// formatters; future analytics (domain/TLD, registered-domain, country,
// activity-category, scan-status groups per the Stage 2 spec's "future
// analytics compatibility" section) are expected to call groupBy() with a
// different key/label function rather than inventing a parallel grouping
// mechanism per feature. Folder groups are deliberately NOT built here --
// folder membership is hierarchical (a branch, via parentId chains), not a
// flat partition like the groups below, so folder navigation keeps reusing
// the existing selectedFolder/matchesFolder mechanism in foldertree.js.
// Duplicate-group detection also keeps living in duplicates.js (the one
// place that decides "more than one entry" is a duplicate) so the two
// modules never have two competing definitions of the same thing.

// Partitions `entries` into groups by whatever key keyFn returns for each
// entry (entries whose keyFn returns null/undefined are omitted). Order of
// the returned groups follows first-seen key order, not sorted -- callers
// that want a specific order (e.g. alphabetical) sort the result themselves.
export function groupBy(entries, keyFn, labelFn = (key) => key) {
  const byKey = new Map();
  for (const entry of entries) {
    const key = keyFn(entry);
    if (key == null) continue;
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push(entry);
  }
  const groups = [];
  for (const [key, list] of byKey) {
    groups.push({ key, label: labelFn(key, list), count: list.length, entries: list });
  }
  return groups;
}

// One group per distinct URL among bookmark entries (folders excluded) --
// every bookmark, not just duplicates. Sorted alphabetically by URL so the
// list is stable and scannable regardless of import/bookmark order.
export function uniqueUrlGroups(bookmarkEntries) {
  return groupBy(
    bookmarkEntries.filter((e) => !e.isFolder && e.url),
    (e) => e.url
  ).sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

// Shared "Copy URLs" / "Copy titles and URLs" text formatters -- pure, so
// the clipboard call site only has to join(entries) and hand the string to
// navigator.clipboard.writeText(). One entry per line, consistent across
// both distributions.
export function formatUrlsList(entries) {
  return entries.map((e) => e.url).join('\n');
}

export function formatTitlesAndUrlsList(entries) {
  return entries.map((e) => `${e.title}\t${e.url}`).join('\n');
}
