import { test, assert, assertEqual } from '../harness.js';
import { escapeHtml, generateNetscapeHtml, parseNetscapeHtml, generateJsonBackup, parseJsonBackup } from '../../src/importexport.js';

test('escapeHtml: escapes all five special characters', () => {
  assertEqual(escapeHtml(`&<>"'`), '&amp;&lt;&gt;&quot;&#39;');
});

test('HTML export/import: round trips plain title/url/folder path', () => {
  const entries = [
    { title: 'Work', isFolder: true, path: [], url: null },
    { title: 'Example', url: 'http://example.com/page?x=1', isFolder: false, path: ['Work'], dateAdded: 1000 },
  ];
  const html = generateNetscapeHtml(entries);
  const parsed = parseNetscapeHtml(html);
  assertEqual(parsed.length, 1);
  assertEqual(parsed[0].title, 'Example');
  assertEqual(parsed[0].url, 'http://example.com/page?x=1');
  assertEqual(parsed[0].path, ['Work']);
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

test('parseNetscapeHtml: nested folder structure is preserved', () => {
  const entries = [
    { title: 'A', isFolder: true, path: [] },
    { title: 'B', isFolder: true, path: ['A'] },
    { title: 'Deep', url: 'http://deep.example/', isFolder: false, path: ['A', 'B'] },
  ];
  const html = generateNetscapeHtml(entries);
  const parsed = parseNetscapeHtml(html);
  assertEqual(parsed.length, 1);
  assertEqual(parsed[0].path, ['A', 'B']);
});

test('JSON export/import: round trips url/title/path including special characters', () => {
  const entries = [{ title: 'Quote " and \\ backslash', url: 'http://example.com/a?b="c"', path: ['Folder'], isFolder: false }];
  const json = generateJsonBackup(entries, {});
  const parsed = parseJsonBackup(json);
  assertEqual(parsed.length, 1);
  assertEqual(parsed[0].title, entries[0].title);
  assertEqual(parsed[0].url, entries[0].url);
  assertEqual(parsed[0].path, entries[0].path);
});

test('JSON export: attaches matching test result by URL', () => {
  const entries = [{ title: 'T', url: 'http://x.com/', path: [], isFolder: false }];
  const results = { 'http://x.com/': { classification: 'working', httpStatus: 200 } };
  const json = generateJsonBackup(entries, results);
  const parsedRaw = JSON.parse(json);
  assertEqual(parsedRaw.items[0].testResult.classification, 'working');
});
