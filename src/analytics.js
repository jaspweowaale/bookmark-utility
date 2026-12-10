// Pure analytics distributions shared by both distributions. Every
// function returns src/groups.js's shared shape -- an array of {key,
// label, count, entries} -- so the SAME chart-rendering (src/charts.js)
// and group-navigation code (dashboard.js/portable-ui/app.js) drives every
// distribution below without a per-chart-type special case. `entries` is
// always a subset of the `bookmarkEntries` passed in, identified by stable
// bookmark id (never URL) -- same requirement Stage 2's url/duplicate
// groups already follow. No i18n here by design (same as duplicates.js/
// linktest.js) -- bucket `key`/`label` are stable, language-neutral codes;
// translating them to display text is the UI layer's job (same pattern
// dashboard.js/portable-ui/app.js already use for STATUS_KEYS/MANUAL_KEYS).
import { groupBy } from './groups.js';
import { getUrlKind, parseDomain } from './domains.js';
import { isConfirmedBroken, safeUrlParse } from './linktest.js';

// A bucket key used for every "not a normal public web host" URL, shared
// by domain/registered-domain/subdomain distributions so the three never
// disagree about which bookmarks are IPs/localhost/private/unsupported.
function specialOrDomain(entry, domainPart) {
  const kind = getUrlKind(entry.url);
  if (kind !== 'normal') return `special:${kind}`;
  return domainPart(parseDomain(entry.url));
}

export function domainExtensionDistribution(bookmarkEntries) {
  return groupBy(bookmarkEntries, (e) => specialOrDomain(e, (d) => d.extension || '(none)'));
}

export function registeredDomainDistribution(bookmarkEntries) {
  return groupBy(bookmarkEntries, (e) => specialOrDomain(e, (d) => d.registeredDomain));
}

export function subdomainDistribution(bookmarkEntries) {
  return groupBy(bookmarkEntries, (e) => specialOrDomain(e, (d) => (d.subdomain === '' ? '(none)' : d.subdomain)));
}

// "Most bookmarked domains": registeredDomainDistribution sorted
// descending by bookmark count, with the special:* (ip/localhost/private/
// unsupported-scheme) buckets excluded -- those are not real domains.
// Callers slice the top N for a ranked bar chart; unlike
// registeredDomainDistribution itself, this is never capped/merged into an
// "Other" bucket -- it is a ranking, not a full distribution.
export function topDomains(bookmarkEntries) {
  return registeredDomainDistribution(bookmarkEntries)
    .filter((g) => !String(g.key).startsWith('special:'))
    .sort((a, b) => b.count - a.count);
}

export function healthDistribution(bookmarkEntries, resultsByUrl) {
  return groupBy(bookmarkEntries, (e) => {
    const result = resultsByUrl[e.url] || null;
    if (!result) return 'untested';
    if (isConfirmedBroken(result)) return 'dead-confirmed';
    if (result.classification === 'working') return 'working';
    if (result.classification === 'redirected') return 'redirected';
    if (result.classification === 'skipped') return 'skipped';
    // other-error, connection-failed, or an unconfirmed (HEAD-only)
    // not-found/gone -- none of these are a confirmed dead link, same
    // reasoning as simplelabels.js's "Could not verify" bucket.
    return 'could-not-verify';
  });
}

// Partitions ALL bookmarks by how many copies of their URL exist.
// duplicateGroups is the SAME detection src/duplicates.js's
// findDuplicates() already produced elsewhere in the caller -- never
// re-detected here, so this can never disagree with the existing
// Duplicates tab/Stage 2 "Duplicate groups" stat about what counts as a
// duplicate.
export function duplicateDistribution(bookmarkEntries, duplicateGroups) {
  const countByUrl = new Map();
  for (const g of duplicateGroups) countByUrl.set(g.url, g.entries.length);
  return groupBy(bookmarkEntries, (e) => {
    const n = countByUrl.get(e.url) || 1;
    if (n === 1) return 'unique';
    if (n === 2) return 'copies-2';
    if (n === 3) return 'copies-3';
    return 'copies-4-plus';
  });
}

const FOLDER_SIZE_BUCKETS = [
  { key: '1-5', min: 1, max: 5 },
  { key: '6-20', min: 6, max: 20 },
  { key: '21-50', min: 21, max: 50 },
  { key: '50+', min: 51, max: Infinity },
];

// Folder-SIZE histogram (how many bookmarks live in small/medium/large
// folders), not a per-folder list -- Stage 2's "Folders" stat-click list
// already covers per-folder navigation; this is a different view. Each
// bucket's `entries` is the union of bookmarks directly inside any folder
// whose own direct (non-recursive) bookmark count falls in that bucket's
// range. Folders with zero direct bookmarks contribute no entries to any
// bucket (there is nothing to click into), so they are never represented.
export function folderSizeDistribution(bookmarkEntries, flatEntries) {
  const directCountByFolder = new Map();
  for (const e of bookmarkEntries) {
    directCountByFolder.set(e.parentId, (directCountByFolder.get(e.parentId) || 0) + 1);
  }
  const bucketForCount = (n) => FOLDER_SIZE_BUCKETS.find((b) => n >= b.min && n <= b.max);
  const folderIdsByBucket = new Map(FOLDER_SIZE_BUCKETS.map((b) => [b.key, new Set()]));
  for (const e of flatEntries) {
    if (!e.isFolder) continue;
    const bucket = bucketForCount(directCountByFolder.get(e.id) || 0);
    if (bucket) folderIdsByBucket.get(bucket.key).add(e.id);
  }
  return FOLDER_SIZE_BUCKETS.map((b) => {
    const folderIds = folderIdsByBucket.get(b.key);
    const entries = bookmarkEntries.filter((e) => folderIds.has(e.parentId));
    return { key: b.key, label: b.key, count: entries.length, entries };
  }).filter((b) => b.count > 0);
}

export function schemeDistribution(bookmarkEntries) {
  return groupBy(bookmarkEntries, (e) => {
    const parsed = safeUrlParse(e.url);
    if (!parsed) return 'other';
    if (parsed.protocol === 'https:') return 'https';
    if (parsed.protocol === 'http:') return 'http';
    return 'other';
  });
}

export function uniqueUrlCount(entries) {
  return new Set(entries.map((e) => e.url)).size;
}

// Distinct registered-domain count among `entries` (special:* kinds counted
// as their own one-off "domain" each, e.g. "every IP address" isn't lumped
// into a single count) -- used for a distribution's summary line
// ("N bookmarks across M domains"), distinguishing bookmark counts from
// unique-URL counts from domain counts per the Stage 3 spec.
export function distinctDomainCount(entries) {
  const domains = new Set();
  for (const e of entries) {
    const kind = getUrlKind(e.url);
    domains.add(kind !== 'normal' ? `special:${kind}` : parseDomain(e.url).registeredDomain);
  }
  return domains.size;
}

// Caps a groups list to at most maxSegments, merging every group beyond
// the (maxSegments - 1) largest into one synthetic '(other)' bucket --
// keeps a pie/donut legible regardless of how many distinct domains/
// extensions/subdomains a real collection contains. Callers that want
// every row individually addressable (e.g. a scrollable bar list, or
// topDomains()'s already-bounded top-N ranking) don't call this.
export function capGroups(groups, maxSegments = 8) {
  if (groups.length <= maxSegments) return groups;
  const sorted = groups.slice().sort((a, b) => b.count - a.count);
  const kept = sorted.slice(0, maxSegments - 1);
  const rest = sorted.slice(maxSegments - 1);
  const otherEntries = rest.flatMap((g) => g.entries);
  return [...kept, { key: '(other)', label: '(other)', count: otherEntries.length, entries: otherEntries }];
}
