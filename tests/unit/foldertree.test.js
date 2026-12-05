import { test, assert, assertEqual } from '../harness.js';
import { buildFolderTree, allFolderKeys, pathsEqual } from '../../src/foldertree.js';

test('buildFolderTree: nests folders by path, ignores bookmarks', () => {
  const flat = [
    { isFolder: true, title: 'A', path: [] },
    { isFolder: true, title: 'B', path: ['A'] },
    { isFolder: false, title: 'bm', path: ['A'], url: 'https://example.com/' },
  ];
  const tree = buildFolderTree(flat);
  assertEqual(tree.length, 1);
  assertEqual(tree[0].title, 'A');
  assertEqual(tree[0].children.length, 1);
  assertEqual(tree[0].children[0].title, 'B');
  assertEqual(tree[0].children[0].fullPath, ['A', 'B']);
});

test('allFolderKeys: depth-first, one key per folder', () => {
  const flat = [
    { isFolder: true, title: 'A', path: [] },
    { isFolder: true, title: 'B', path: ['A'] },
    { isFolder: true, title: 'C', path: [] },
  ];
  const tree = buildFolderTree(flat);
  const keys = allFolderKeys(tree);
  assertEqual(keys.length, 3);
});

test('pathsEqual: null-safe, order-sensitive', () => {
  assert(pathsEqual(['A', 'B'], ['A', 'B']));
  assert(!pathsEqual(['A', 'B'], ['A']));
  assert(!pathsEqual(['A', 'B'], ['B', 'A']));
  assert(!pathsEqual(null, ['A']));
  assert(!pathsEqual(['A'], null));
});
