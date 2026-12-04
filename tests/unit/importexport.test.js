import { test, assert, assertEqual } from '../harness.js';
import { escapeHtml, generateNetscapeHtml, parseNetscapeHtml, generateJsonBackup, parseJsonBackup } from '../../src/importexport.js';

// Independent re-implementation of tree reconstruction, deliberately NOT
// reusing src/importexport.js's own buildNested() -- comparing a function's
// output against a tree built by the same function would never catch a bug
// in that function. Keyed by id/parentId, same contract the real code uses,
// but written separately here so these tests can actually fail if the real
// implementation silently falls back to name-based matching.
function toTree(entries) {
  const nodes = new Map([[null, { title: null, children: [] }]]);
  for (const e of entries) {
    if (e.isFolder) nodes.set(e.id, { title: e.title, dateAdded: e.dateAdded || null, children: [] });
  }
  for (const e of entries) {
    const parent = nodes.get(e.parentId != null ? e.parentId : null) || nodes.get(null);
    if (e.isFolder) {
      parent.children.push({ kind: 'folder', ...nodes.get(e.id) });
    } else if (e.url) {
      parent.children.push({ kind: 'bookmark', title: e.title, url: e.url });
    }
  }
  return nodes.get(null);
}

test('escapeHtml: escapes all five special characters', () => {
  assertEqual(escapeHtml(`&<>"'`), '&amp;&lt;&gt;&quot;&#39;');
});

test('HTML export/import: round trips plain title/url/folder path', () => {
  const entries = [
    { id: 'f1', parentId: null, title: 'Work', isFolder: true, path: [], url: null, dateAdded: null },
    { id: 'b1', parentId: 'f1', title: 'Example', url: 'http://example.com/page?x=1', isFolder: false, path: ['Work'], dateAdded: 1000 },
  ];
  const html = generateNetscapeHtml(entries);
  const parsed = parseNetscapeHtml(html);
  const bookmarks = parsed.filter((p) => !p.isFolder);
  const folders = parsed.filter((p) => p.isFolder);
  assertEqual(folders.length, 1);
  assertEqual(bookmarks.length, 1);
  assertEqual(bookmarks[0].title, 'Example');
  assertEqual(bookmarks[0].url, 'http://example.com/page?x=1');
  assertEqual(bookmarks[0].path, ['Work']);
  assertEqual(bookmarks[0].parentId, folders[0].id);
});

test('HTML export: malicious title/url cannot break out of markup, and round trips as plain text', () => {
  const evilTitle = 'Evil<script>alert(1)</script>';
  const evilUrl = 'http://x.com/?a="><script>alert(1)</script>';
  const entries = [{ title: evilTitle, url: evilUrl, isFolder: false, path: [], dateAdded: null }];
  const html = generateNetscapeHtml(entries);
  assert(!html.includes('<script>'), 'raw <script> tag must not appear in generated HTML');
  assert(html.includes('&lt;script&gt;'), 'script tag must be escaped as entities');

  const parsed = parseNetscapeHtml(html);
  assertEqual(parsed.length, 1);
  assertEqual(parsed[0].title, evilTitle);
  assertEqual(parsed[0].url, evilUrl);
});

test('HTML round trip: 3-level nesting reproduces the exact same tree (compared structurally, not just path strings)', () => {
  const entries = [
    { id: 'a', parentId: null, title: 'A', isFolder: true, path: [], url: null },
    { id: 'b', parentId: 'a', title: 'B', isFolder: true, path: ['A'], url: null },
    { id: 'c', parentId: 'b', title: 'C', isFolder: true, path: ['A', 'B'], url: null },
    { id: 'd1', parentId: 'c', title: 'Deep', url: 'http://deep.example/', isFolder: false, path: ['A', 'B', 'C'] },
  ];
  const originalTree = toTree(entries);
  const parsed = parseNetscapeHtml(generateNetscapeHtml(entries));
  const roundTrippedTree = toTree(parsed);
  assertEqual(roundTrippedTree, originalTree);
});

test('identically named sibling folders remain structurally distinct across an HTML round trip', () => {
  // The defect this fixes: two folders sharing a name AND a parent used to
  // collide onto one synthetic node when reconstruction was keyed by
  // `path.concat([title])` instead of a real id. Each "Archive" below must
  // keep its own single child after round-tripping, not merge into one
  // folder holding both (or either child landing in the wrong copy).
  const entries = [
    { id: 'p', parentId: null, title: 'Projects', isFolder: true, path: [], url: null },
    { id: 'arc1', parentId: 'p', title: 'Archive', isFolder: true, path: ['Projects'], url: null },
    { id: 'arc1-item', parentId: 'arc1', title: 'First', url: 'http://example.com/first', isFolder: false, path: ['Projects', 'Archive'] },
    { id: 'arc2', parentId: 'p', title: 'Archive', isFolder: true, path: ['Projects'], url: null },
    { id: 'arc2-item', parentId: 'arc2', title: 'Second', url: 'http://example.com/second', isFolder: false, path: ['Projects', 'Archive'] },
  ];
  const parsed = parseNetscapeHtml(generateNetscapeHtml(entries));
  const folders = parsed.filter((e) => e.isFolder && e.title === 'Archive');
  assertEqual(folders.length, 2, 'both Archive folders must survive as two distinct nodes');
  const bookmarks = parsed.filter((e) => !e.isFolder);
  assertEqual(bookmarks.length, 2);
  for (const folder of folders) {
    const children = bookmarks.filter((b) => b.parentId === folder.id);
    assertEqual(children.length, 1, `each Archive folder must keep exactly its own one child, got ${children.length} for folder id ${folder.id}`);
  }
  const firstParent = bookmarks.find((b) => b.title === 'First').parentId;
  const secondParent = bookmarks.find((b) => b.title === 'Second').parentId;
  assert(firstParent !== secondParent, 'the two same-named folders must not have been merged into one');
});

test('empty folders survive an HTML export/import round trip', () => {
  const entries = [
    { id: 'e1', parentId: null, title: 'Empty Folder', isFolder: true, path: [], url: null },
    { id: 'b1', parentId: null, title: 'Root bookmark', url: 'http://example.com/root', isFolder: false, path: [] },
  ];
  const parsed = parseNetscapeHtml(generateNetscapeHtml(entries));
  const emptyFolder = parsed.find((e) => e.isFolder && e.title === 'Empty Folder');
  assert(!!emptyFolder, 'the empty folder must still exist as its own entry after round-tripping');
  const childrenOfEmpty = parsed.filter((e) => e.parentId === emptyFolder.id);
  assertEqual(childrenOfEmpty.length, 0);
});

test('folder ADD_DATE (dateAdded) round trips, not just bookmark ADD_DATE', () => {
  const entries = [{ id: 'f1', parentId: null, title: 'Dated Folder', isFolder: true, path: [], url: null, dateAdded: 1700000000000 }];
  const parsed = parseNetscapeHtml(generateNetscapeHtml(entries));
  assertEqual(parsed.length, 1);
  // Netscape ADD_DATE is whole seconds -- sub-second precision is a known,
  // documented limitation of the format itself, not something this parser
  // can recover; round to the same second before comparing.
  assertEqual(Math.round(parsed[0].dateAdded / 1000), Math.round(entries[0].dateAdded / 1000));
});

test('root-level bookmarks and root-level folders both get parentId null and empty path', () => {
  const entries = [
    { id: 'f1', parentId: null, title: 'Root Folder', isFolder: true, path: [], url: null },
    { id: 'b1', parentId: null, title: 'Root bookmark', url: 'http://example.com/', isFolder: false, path: [] },
  ];
  const parsed = parseNetscapeHtml(generateNetscapeHtml(entries));
  for (const e of parsed) {
    assertEqual(e.parentId, null);
    assertEqual(e.path, []);
  }
});

test('duplicate-URL bookmarks in separate folders keep their own distinct parent after round-tripping', () => {
  const entries = [
    { id: 'fa', parentId: null, title: 'Folder A', isFolder: true, path: [], url: null },
    { id: 'fb', parentId: null, title: 'Folder B', isFolder: true, path: [], url: null },
    { id: 'd1', parentId: 'fa', title: 'Dup 1', url: 'http://example.com/', isFolder: false, path: ['Folder A'] },
    { id: 'd2', parentId: 'fb', title: 'Dup 2', url: 'http://example.com/', isFolder: false, path: ['Folder B'] },
  ];
  const parsed = parseNetscapeHtml(generateNetscapeHtml(entries));
  const dup1 = parsed.find((e) => e.title === 'Dup 1');
  const dup2 = parsed.find((e) => e.title === 'Dup 2');
  assert(dup1.parentId !== dup2.parentId, 'same-URL bookmarks in different folders must not be merged into one parent');
  const folderA = parsed.find((e) => e.isFolder && e.title === 'Folder A');
  const folderB = parsed.find((e) => e.isFolder && e.title === 'Folder B');
  assertEqual(dup1.parentId, folderA.id);
  assertEqual(dup2.parentId, folderB.id);
});

test('JSON round trip: full structural tree (nesting + empty folder) matches the original, compared as a tree', () => {
  const entries = [
    { id: 'a', parentId: null, title: 'A', isFolder: true, path: [], url: null },
    { id: 'empty', parentId: 'a', title: 'Empty', isFolder: true, path: ['A'], url: null },
    { id: 'b1', parentId: 'a', title: 'Leaf', url: 'http://example.com/leaf', isFolder: false, path: ['A'] },
  ];
  const originalTree = toTree(entries);
  const parsed = parseJsonBackup(generateJsonBackup(entries, {}));
  const roundTrippedTree = toTree(parsed);
  assertEqual(roundTrippedTree, originalTree);
});

test('JSON export/import: round trips url/title/path including special characters', () => {
  const entries = [{ id: 'b1', parentId: null, title: 'Quote " and \\ backslash', url: 'http://example.com/a?b="c"', path: ['Folder'], isFolder: false }];
  const json = generateJsonBackup(entries, {});
  const parsed = parseJsonBackup(json);
  assertEqual(parsed.length, 1);
  assertEqual(parsed[0].title, entries[0].title);
  assertEqual(parsed[0].url, entries[0].url);
  assertEqual(parsed[0].path, entries[0].path);
});

test('JSON export: attaches matching test result by URL', () => {
  const entries = [{ id: 'b1', parentId: null, title: 'T', url: 'http://x.com/', path: [], isFolder: false }];
  const results = { 'http://x.com/': { classification: 'working', httpStatus: 200 } };
  const json = generateJsonBackup(entries, results);
  const parsedRaw = JSON.parse(json);
  assertEqual(parsedRaw.items[0].testResult.classification, 'working');
});

test('JSON export: folder items carry no url/testResult fields', () => {
  const entries = [{ id: 'f1', parentId: null, title: 'Folder', isFolder: true, path: [], url: null }];
  const parsedRaw = JSON.parse(generateJsonBackup(entries, {}));
  assertEqual(parsedRaw.items[0].isFolder, true);
  assert(!('url' in parsedRaw.items[0]) || parsedRaw.items[0].url == null, 'folder items must not carry a url');
  assert(!('testResult' in parsedRaw.items[0]), 'folder items must not carry a testResult');
});
