import { test, assert, assertEqual } from '../harness.js';
import { findDuplicates } from '../../src/duplicates.js';

function entry(id, url, title = 't', path = []) {
  return { id, url, title, path, isFolder: false };
}

test('duplicates: groups exact URL matches, ignores unique and folders', () => {
  const entries = [
    entry('1', 'http://a.com/'),
    entry('2', 'http://a.com/'),
    entry('3', 'http://b.com/'),
    { id: 'f', url: null, isFolder: true, title: 'Folder', path: [] },
  ];
  const groups = findDuplicates(entries);
  assertEqual(groups.length, 1);
  assertEqual(groups[0].url, 'http://a.com/');
  assertEqual(groups[0].entries.map((e) => e.id), ['1', '2']);
});

test('duplicates: exact-match only, trailing slash counts as different URL', () => {
  const entries = [entry('1', 'http://a.com/'), entry('2', 'http://a.com')];
  const groups = findDuplicates(entries);
  assertEqual(groups.length, 0);
});

test('duplicates: three-way duplicate shows all locations', () => {
  const entries = [
    entry('1', 'http://a.com/', 't1', ['Work']),
    entry('2', 'http://a.com/', 't2', ['Personal']),
    entry('3', 'http://a.com/', 't3', ['Work', 'Sub']),
  ];
  const groups = findDuplicates(entries);
  assertEqual(groups.length, 1);
  assert(groups[0].entries.length === 3);
});
