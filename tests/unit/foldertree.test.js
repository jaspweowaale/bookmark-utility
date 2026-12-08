import { test, assert, assertEqual } from '../harness.js';
import { buildFolderTree, allFolderKeys, pathsEqual, collectBranch, recomputePaths } from '../../src/foldertree.js';

test('buildFolderTree: nests folders by id/parentId, ignores bookmarks', () => {
  const flat = [
    { id: 'a', parentId: null, isFolder: true, title: 'A', path: [] },
    { id: 'b', parentId: 'a', isFolder: true, title: 'B', path: ['A'] },
    { id: 'bm', parentId: 'b', isFolder: false, title: 'bm', path: ['A', 'B'], url: 'https://example.com/' },
  ];
  const tree = buildFolderTree(flat);
  assertEqual(tree.length, 1);
  assertEqual(tree[0].title, 'A');
  assertEqual(tree[0].id, 'a');
  assertEqual(tree[0].children.length, 1);
  assertEqual(tree[0].children[0].title, 'B');
  assertEqual(tree[0].children[0].id, 'b');
  assertEqual(tree[0].children[0].fullPath, ['A', 'B']);
});

// The defect this id-based rebuild exists to fix: two folders with the
// identical name as direct siblings (chrome.bookmarks has no uniqueness
// constraint on folder titles) must still produce two distinct nodes with
// two distinct subtrees, never merged into one.
test('buildFolderTree: two identically-named sibling folders stay distinct', () => {
  const flat = [
    { id: 'w1', parentId: null, isFolder: true, title: 'Work', path: [] },
    { id: 'w1-child', parentId: 'w1', isFolder: true, title: 'Sub', path: ['Work'] },
    { id: 'w2', parentId: null, isFolder: true, title: 'Work', path: [] },
    { id: 'w2-child', parentId: 'w2', isFolder: true, title: 'Sub', path: ['Work'] },
  ];
  const tree = buildFolderTree(flat);
  assertEqual(tree.length, 2);
  assertEqual(tree[0].id, 'w1');
  assertEqual(tree[1].id, 'w2');
  assertEqual(tree[0].children.length, 1);
  assertEqual(tree[0].children[0].id, 'w1-child');
  assertEqual(tree[1].children.length, 1);
  assertEqual(tree[1].children[0].id, 'w2-child');
});

test('allFolderKeys: depth-first, one key per folder', () => {
  const flat = [
    { id: 'a', parentId: null, isFolder: true, title: 'A', path: [] },
    { id: 'b', parentId: 'a', isFolder: true, title: 'B', path: ['A'] },
    { id: 'c', parentId: null, isFolder: true, title: 'C', path: [] },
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

test('collectBranch: selected folder, nested folders, bookmarks, empty folder -- unrelated siblings excluded', () => {
  const flat = [
    { id: 'root1', parentId: null, isFolder: true, title: 'Unrelated', path: [] },
    { id: 'u-bm', parentId: 'root1', isFolder: false, title: 'outside', url: 'https://outside.example/', path: ['Unrelated'] },
    { id: 'branch', parentId: null, isFolder: true, title: 'Branch', path: [] },
    { id: 'branch-bm', parentId: 'branch', isFolder: false, title: 'in branch', url: 'https://in.example/', path: ['Branch'] },
    { id: 'branch-sub', parentId: 'branch', isFolder: true, title: 'Sub', path: ['Branch'] },
    { id: 'branch-sub-bm', parentId: 'branch-sub', isFolder: false, title: 'deep', url: 'https://deep.example/', path: ['Branch', 'Sub'] },
    { id: 'branch-empty', parentId: 'branch', isFolder: true, title: 'EmptySub', path: ['Branch'] },
  ];
  const branch = collectBranch(flat, 'branch');
  const ids = branch.map((e) => e.id);
  assertEqual(ids, ['branch', 'branch-bm', 'branch-sub', 'branch-sub-bm', 'branch-empty']);
  assert(!ids.includes('root1'), 'unrelated top-level folder excluded');
  assert(!ids.includes('u-bm'), 'bookmark in an unrelated folder excluded');
});

// Two folders named identically but in different locations: selecting one
// must only ever collect ITS OWN subtree, never the other's, because
// collectBranch works by id, not by name or path.
test('collectBranch: identically-named folders in different locations never cross-contaminate', () => {
  const flat = [
    { id: 'p1', parentId: null, isFolder: true, title: 'Parent1', path: [] },
    { id: 'dup1', parentId: 'p1', isFolder: true, title: 'Notes', path: ['Parent1'] },
    { id: 'dup1-bm', parentId: 'dup1', isFolder: false, title: 'n1', url: 'https://n1.example/', path: ['Parent1', 'Notes'] },
    { id: 'p2', parentId: null, isFolder: true, title: 'Parent2', path: [] },
    { id: 'dup2', parentId: 'p2', isFolder: true, title: 'Notes', path: ['Parent2'] },
    { id: 'dup2-bm', parentId: 'dup2', isFolder: false, title: 'n2', url: 'https://n2.example/', path: ['Parent2', 'Notes'] },
  ];
  const branch1 = collectBranch(flat, 'dup1').map((e) => e.id);
  const branch2 = collectBranch(flat, 'dup2').map((e) => e.id);
  assertEqual(branch1, ['dup1', 'dup1-bm']);
  assertEqual(branch2, ['dup2', 'dup2-bm']);
});

test('recomputePaths: renamed ancestor title propagates to descendants, originals untouched', () => {
  const original = [
    { id: 'a', parentId: null, isFolder: true, title: 'OldName', path: [] },
    { id: 'b', parentId: 'a', isFolder: true, title: 'Sub', path: ['OldName'] },
    { id: 'bm', parentId: 'b', isFolder: false, title: 'x', url: 'https://x.example/', path: ['OldName', 'Sub'] },
  ];
  // Simulate a rename: a new array with only the renamed folder's title
  // changed, same objects otherwise -- this is exactly what the app does
  // before calling recomputePaths.
  const renamed = original.map((e) => (e.id === 'a' ? { ...e, title: 'NewName' } : e));
  const result = recomputePaths(renamed);
  const bm = result.find((e) => e.id === 'bm');
  const sub = result.find((e) => e.id === 'b');
  assertEqual(bm.path, ['NewName', 'Sub']);
  assertEqual(sub.path, ['NewName']);
  // The pre-rename array (and the objects in it) must be untouched -- this
  // is the guarantee that makes it safe to call against the portable
  // utility's workingTree, which can share objects with originalImportedTree.
  assertEqual(original[0].title, 'OldName');
  assertEqual(original[1].path, ['OldName']);
});
