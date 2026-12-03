import { test, assert, assertEqual } from '../harness.js';
import { flatten, folderPathString, flaggedTitle, isFlagged, unflaggedTitle, FLAG_PREFIXES } from '../../src/bookmarks.js';

const sampleTree = [
  {
    id: '0',
    title: '',
    children: [
      {
        id: '1',
        parentId: '0',
        index: 0,
        title: 'Bookmarks bar',
        children: [
          {
            id: '2',
            parentId: '1',
            index: 0,
            title: 'Folder A',
            children: [
              { id: '3', parentId: '2', index: 0, title: 'Site', url: 'http://example.com/', dateAdded: 1000 },
            ],
          },
          { id: '4', parentId: '1', index: 1, title: 'Top bookmark', url: 'http://top.com/' },
        ],
      },
    ],
  },
];

test('flatten: preserves hierarchy and order', () => {
  const entries = flatten(sampleTree);
  const byId = Object.fromEntries(entries.map((e) => [e.id, e]));
  assertEqual(byId['1'].path, [], 'Bookmarks bar is top-level, no leaked root segment');
  assertEqual(byId['2'].path, ['Bookmarks bar']);
  assertEqual(byId['3'].path, ['Bookmarks bar', 'Folder A']);
  assertEqual(byId['4'].path, ['Bookmarks bar']);
  assert(byId['3'].url === 'http://example.com/');
  assert(byId['2'].isFolder === true);
  assert(byId['3'].isFolder === false);
});

test('flatten: order matches sibling order within a parent', () => {
  const entries = flatten(sampleTree);
  const siblingIds = entries.filter((e) => e.parentId === '1').map((e) => e.id);
  assertEqual(siblingIds, ['2', '4']);
});

test('folderPathString: formats path, (root) for empty path', () => {
  const entries = flatten(sampleTree);
  const byId = Object.fromEntries(entries.map((e) => [e.id, e]));
  assertEqual(folderPathString(byId['3']), 'Bookmarks bar / Folder A');
  assertEqual(folderPathString(byId['1']), '(root)');
});

test('flag/unflag: exact round trip of the original title', () => {
  const original = 'My Site';
  const flagged = flaggedTitle('not-found', original);
  assert(isFlagged(flagged));
  assertEqual(unflaggedTitle(flagged), original);
});

test('flag/unflag: gone uses a distinct prefix from not-found', () => {
  const a = flaggedTitle('not-found', 'X');
  const b = flaggedTitle('gone', 'X');
  assert(a !== b);
  assertEqual(unflaggedTitle(a), 'X');
  assertEqual(unflaggedTitle(b), 'X');
});

test('unflaggedTitle: returns input unchanged when not flagged', () => {
  assertEqual(unflaggedTitle('Plain title'), 'Plain title');
});

test('flaggedTitle: throws for any classification other than not-found/gone — the last-line-of-defense against flagging something that was never confirmed dead', () => {
  assertEqual(Object.keys(FLAG_PREFIXES).sort(), ['gone', 'not-found']);
  for (const c of ['working', 'redirected', 'other-error', 'connection-failed', 'skipped', 'untested']) {
    let threw = false;
    try {
      flaggedTitle(c, 'X');
    } catch {
      threw = true;
    }
    assert(threw, `flaggedTitle('${c}', ...) should throw, not silently flag it`);
  }
});
