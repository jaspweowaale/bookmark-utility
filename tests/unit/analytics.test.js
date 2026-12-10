import { test, assert, assertEqual } from '../harness.js';
import {
  domainExtensionDistribution, registeredDomainDistribution, subdomainDistribution,
  topDomains, healthDistribution, duplicateDistribution, folderSizeDistribution,
  schemeDistribution, uniqueUrlCount, distinctDomainCount, capGroups,
} from '../../src/analytics.js';
import { findDuplicates } from '../../src/duplicates.js';

const entries = [
  { id: '1', url: 'https://example.com/', parentId: 'f1' },
  { id: '2', url: 'https://www.example.com/', parentId: 'f1' },
  { id: '3', url: 'https://example.co.uk/', parentId: 'f1' },
  { id: '4', url: 'http://example.com/', parentId: 'f2' }, // same path, http not https -- distinct URL from #1
  { id: '5', url: 'http://192.168.1.1/admin', parentId: 'f2' },
  { id: '6', url: 'https://example.com/', parentId: 'f2' }, // exact duplicate of #1
];

test('domainExtensionDistribution: buckets by extension, private host gets its own special bucket', () => {
  const groups = domainExtensionDistribution(entries);
  const byKey = Object.fromEntries(groups.map((g) => [g.key, g.count]));
  assertEqual(byKey['.com'], 4); // #1, #2, #4, #6
  assertEqual(byKey['.co.uk'], 1);
  assertEqual(byKey['special:private'], 1);
});

test('registeredDomainDistribution: example.com groups www/non-www together, co.uk stays separate', () => {
  const groups = registeredDomainDistribution(entries);
  const byKey = Object.fromEntries(groups.map((g) => [g.key, g.count]));
  assertEqual(byKey['example.com'], 4);
  assertEqual(byKey['example.co.uk'], 1);
});

test('subdomainDistribution: distinguishes www from bare domain', () => {
  const groups = subdomainDistribution(entries);
  const byKey = Object.fromEntries(groups.map((g) => [g.key, g.count]));
  assertEqual(byKey['(none)'], 4);
  assertEqual(byKey['www'], 1);
});

test('topDomains: sorted descending, excludes special:* buckets', () => {
  const top = topDomains(entries);
  assertEqual(top[0].key, 'example.com');
  assertEqual(top[0].count, 4);
  assert(!top.some((g) => String(g.key).startsWith('special:')));
});

test('healthDistribution: untested when no result, confirmed-dead only via GET', () => {
  const resultsByUrl = {
    'https://example.com/': { classification: 'working', method: 'HEAD' },
    'https://example.co.uk/': { classification: 'not-found', method: 'HEAD' }, // not GET-confirmed
    'http://example.com/': { classification: 'not-found', method: 'GET' }, // confirmed dead
  };
  const groups = healthDistribution(entries, resultsByUrl);
  const byKey = Object.fromEntries(groups.map((g) => [g.key, g.count]));
  // resultsByUrl is keyed by URL, not id -- #1 and #6 share the exact same
  // URL (https://example.com/), so both inherit its "working" result.
  assertEqual(byKey['working'], 2);
  assertEqual(byKey['dead-confirmed'], 1);
  assertEqual(byKey['could-not-verify'], 1); // the HEAD-only not-found
  assertEqual(byKey['untested'], 2); // #2 (www.example.com) and #5 (private IP) have no result
});

test('duplicateDistribution: partitions by copy count using the SAME detection as duplicates.js', () => {
  const duplicateGroups = findDuplicates(entries);
  const groups = duplicateDistribution(entries, duplicateGroups);
  const byKey = Object.fromEntries(groups.map((g) => [g.key, g.count]));
  assertEqual(byKey['copies-2'], 2); // #1 and #6 share https://example.com/
  assertEqual(byKey['unique'], 4);
});

test('folderSizeDistribution: buckets by DIRECT bookmark count per folder, empty folders contribute nothing', () => {
  const flatEntries = [
    { id: 'f1', isFolder: true, parentId: null },
    { id: 'f2', isFolder: true, parentId: null },
    { id: 'f3', isFolder: true, parentId: null }, // empty folder, no bookmarks
    ...entries,
  ];
  const groups = folderSizeDistribution(entries, flatEntries);
  const byKey = Object.fromEntries(groups.map((g) => [g.key, g.count]));
  // f1 has 3 direct bookmarks, f2 has 3 direct bookmarks -- both land in 1-5
  assertEqual(byKey['1-5'], 6);
  assert(!('empty' in byKey));
});

test('schemeDistribution: http vs https', () => {
  const groups = schemeDistribution(entries);
  const byKey = Object.fromEntries(groups.map((g) => [g.key, g.count]));
  assertEqual(byKey['https'], 4);
  assertEqual(byKey['http'], 2);
});

test('uniqueUrlCount / distinctDomainCount: distinguish bookmark count from URL count from domain count', () => {
  assertEqual(entries.length, 6);
  assertEqual(uniqueUrlCount(entries), 5); // #1 and #6 share one URL
  assertEqual(distinctDomainCount(entries), 3); // example.com, example.co.uk, special:private
});

test('capGroups: merges the long tail into one (other) bucket, keeps the list short enough to chart', () => {
  // count always equals entries.length, same invariant groupBy() itself
  // maintains -- capGroups derives the merged bucket's count from the
  // merged entries, not from summing the original .count fields.
  const many = Array.from({ length: 10 }, (_, i) => {
    const n = 10 - i;
    return { key: `d${i}.example`, label: `d${i}.example`, count: n, entries: Array.from({ length: n }, (_, j) => ({ id: `d${i}-${j}` })) };
  });
  const capped = capGroups(many, 5);
  assertEqual(capped.length, 5);
  assertEqual(capped[4].key, '(other)');
  // Kept: the 4 largest (counts 10,9,8,7). Merged tail: counts 6,5,4,3,2,1.
  assertEqual(capped[4].count, 6 + 5 + 4 + 3 + 2 + 1);
});

test('capGroups: no-op when already within the limit', () => {
  const few = [{ key: 'a', label: 'a', count: 1, entries: [] }];
  assertEqual(capGroups(few, 5), few);
});
