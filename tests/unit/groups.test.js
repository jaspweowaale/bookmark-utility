import { test, assert, assertEqual } from '../harness.js';
import { groupBy, uniqueUrlGroups, formatUrlsList, formatTitlesAndUrlsList } from '../../src/groups.js';

test('groupBy: partitions by key, skips null keys, preserves first-seen order', () => {
  const entries = [{ id: 1, k: 'a' }, { id: 2, k: null }, { id: 3, k: 'b' }, { id: 4, k: 'a' }];
  const groups = groupBy(entries, (e) => e.k);
  assertEqual(groups.map((g) => g.key), ['a', 'b']);
  assertEqual(groups[0].entries.map((e) => e.id), [1, 4]);
  assertEqual(groups[0].count, 2);
});

test('groupBy: custom labelFn receives key and matched list', () => {
  const entries = [{ k: 'x' }, { k: 'x' }];
  const groups = groupBy(entries, (e) => e.k, (key, list) => `${key} (${list.length})`);
  assertEqual(groups[0].label, 'x (2)');
});

test('uniqueUrlGroups: one group per distinct URL, sorted, folders excluded', () => {
  const entries = [
    { id: 'f', isFolder: true, url: null },
    { id: 'b1', isFolder: false, url: 'https://b.example/' },
    { id: 'a1', isFolder: false, url: 'https://a.example/' },
    { id: 'a2', isFolder: false, url: 'https://a.example/' },
  ];
  const groups = uniqueUrlGroups(entries);
  assertEqual(groups.map((g) => g.key), ['https://a.example/', 'https://b.example/']);
  assertEqual(groups[0].count, 2);
  assertEqual(groups[1].count, 1);
});

test('uniqueUrlGroups: no bookmarks produces no groups', () => {
  assertEqual(uniqueUrlGroups([]), []);
  assertEqual(uniqueUrlGroups([{ id: 'f', isFolder: true, url: null }]), []);
});

test('formatUrlsList / formatTitlesAndUrlsList: one entry per line, tab-separated title/url', () => {
  const entries = [{ title: 'A', url: 'https://a.example/' }, { title: 'B', url: 'https://b.example/' }];
  assertEqual(formatUrlsList(entries), 'https://a.example/\nhttps://b.example/');
  assertEqual(formatTitlesAndUrlsList(entries), 'A\thttps://a.example/\nB\thttps://b.example/');
  assertEqual(formatUrlsList([]), '');
});
