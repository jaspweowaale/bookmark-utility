// Exact URL match only (v0.1.0). Trailing slashes, query order, fragments, etc.
// are treated as distinct URLs by design — documented limitation, not a bug.
export function findDuplicates(entries) {
  const byUrl = new Map();
  for (const e of entries) {
    if (e.isFolder || !e.url) continue;
    if (!byUrl.has(e.url)) byUrl.set(e.url, []);
    byUrl.get(e.url).push(e);
  }
  const groups = [];
  for (const [url, list] of byUrl) {
    if (list.length > 1) groups.push({ url, entries: list });
  }
  return groups;
}
