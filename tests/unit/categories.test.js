import { test, assert, assertEqual } from '../harness.js';
import {
  classifyBookmark, effectiveCategory, categoryDistribution, allCategoryOptions,
  CATEGORY_KEYS, UNCLASSIFIED,
} from '../../src/categories.js';

test('classifyBookmark: recognized domain maps to its primary category', () => {
  assertEqual(classifyBookmark({ url: 'https://github.com/foo/bar' }), 'technology');
  assertEqual(classifyBookmark({ url: 'https://www.amazon.com/dp/1234' }), 'shopping');
  assertEqual(classifyBookmark({ url: 'https://www.facebook.com/x' }), 'socialMedia');
});

test('classifyBookmark: .gov/.edu suffix classifies independent of specific domain list', () => {
  assertEqual(classifyBookmark({ url: 'https://www.irs.gov/' }), 'government');
  assertEqual(classifyBookmark({ url: 'https://www.stanford.edu/' }), 'education');
});

test('classifyBookmark: title keyword is only a fallback when the domain gave no match', () => {
  assertEqual(classifyBookmark({ url: 'https://example.com/', title: 'Best travel deals for 2026' }), 'travel');
  // A recognized domain's category wins even if the title also contains an
  // unrelated category's keyword.
  assertEqual(classifyBookmark({ url: 'https://github.com/x', title: 'Flight booking tutorial repo' }), 'technology');
});

test('classifyBookmark: no recognizable signal stays unclassified, never guessed', () => {
  assertEqual(classifyBookmark({ url: 'https://example.com/', title: 'My Bookmark' }), UNCLASSIFIED);
  assertEqual(classifyBookmark({ url: 'http://192.168.1.1/', title: 'Router admin' }), UNCLASSIFIED);
});

test('effectiveCategory: a manual assignment always overrides the automatic classification', () => {
  const entry = { id: 'b1', url: 'https://github.com/x' };
  assertEqual(effectiveCategory(entry, {}), 'technology');
  const assignments = { b1: { id: 'b1', category: 'business', assignedAt: 1 } };
  assertEqual(effectiveCategory(entry, assignments), 'business');
});

test('effectiveCategory: a user-defined custom category name is honored verbatim', () => {
  const entry = { id: 'b2', url: 'https://example.com/' };
  const assignments = { b2: { id: 'b2', category: 'Recipes', assignedAt: 1 } };
  assertEqual(effectiveCategory(entry, assignments), 'Recipes');
});

test('categoryDistribution: groups by effective category, manual overrides included', () => {
  const entries = [
    { id: '1', url: 'https://github.com/a' },
    { id: '2', url: 'https://github.com/b' },
    { id: '3', url: 'https://example.com/' },
  ];
  const assignments = { '3': { id: '3', category: 'technology', assignedAt: 1 } };
  const groups = categoryDistribution(entries, assignments);
  const byKey = Object.fromEntries(groups.map((g) => [g.key, g.count]));
  assertEqual(byKey['technology'], 3);
});

test('allCategoryOptions: built-ins plus unclassified plus any custom category in use', () => {
  const opts = allCategoryOptions({ x: { id: 'x', category: 'Recipes' }, y: { id: 'y', category: 'technology' } });
  assert(CATEGORY_KEYS.every((c) => opts.includes(c)));
  assert(opts.includes(UNCLASSIFIED));
  assert(opts.includes('Recipes'));
  // Built-in categories are never duplicated as "custom" just because
  // they're also used in an assignment.
  assertEqual(opts.filter((o) => o === 'technology').length, 1);
});
