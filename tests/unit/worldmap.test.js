import { test, assert, assertEqual } from '../harness.js';
import {
  project, geometryToPath, codeForFeature, colorForCount,
  PROJECTION_WIDTH, PROJECTION_HEIGHT,
} from '../../src/worldmap.js';

test('project: maps lon/lat extremes to the projection corners', () => {
  assertEqual(project([-180, 90]), [0, 0]);
  assertEqual(project([180, 90]), [PROJECTION_WIDTH, 0]);
  assertEqual(project([-180, -90]), [0, PROJECTION_HEIGHT]);
  assertEqual(project([0, 0]), [PROJECTION_WIDTH / 2, PROJECTION_HEIGHT / 2]);
});

test('geometryToPath: a simple closed Polygon ring becomes M...L...Z', () => {
  // 4 coordinate entries (GeoJSON LinearRing closure: first === last) ->
  // one M (the first point) plus three L's (every remaining point,
  // including the repeated closing one) plus Z.
  const geom = { type: 'Polygon', coordinates: [[[0, 0], [10, 0], [10, 10], [0, 0]]] };
  const d = geometryToPath(geom);
  assert(d.startsWith('M'));
  assert(d.trim().endsWith('Z'));
  assertEqual(d.split(' ').filter((s) => s.startsWith('L')).length, 3);
});

test('geometryToPath: MultiPolygon concatenates every polygon\'s rings', () => {
  const geom = {
    type: 'MultiPolygon',
    coordinates: [
      [[[0, 0], [1, 0], [1, 1], [0, 0]]],
      [[[5, 5], [6, 5], [6, 6], [5, 5]]],
    ],
  };
  const d = geometryToPath(geom);
  assertEqual((d.match(/Z/g) || []).length, 2);
});

test('geometryToPath: unknown geometry type returns an empty string, never throws', () => {
  assertEqual(geometryToPath({ type: 'Point', coordinates: [0, 0] }), '');
});

test('codeForFeature: plain ISO_A2 passes through unchanged', () => {
  assertEqual(codeForFeature({ ISO_A2: 'VN', NAME: 'Vietnam' }), 'VN');
  assertEqual(codeForFeature({ ISO_A2: 'GB', NAME: 'United Kingdom' }), 'GB');
});

test('codeForFeature: Taiwan\'s "CN-TW" quirk is aliased to TW', () => {
  assertEqual(codeForFeature({ ISO_A2: 'CN-TW', NAME: 'Taiwan' }), 'TW');
});

test('codeForFeature: France/Norway\'s "-99" quirk is recovered via name fallback', () => {
  assertEqual(codeForFeature({ ISO_A2: '-99', ADMIN: 'France', NAME: 'France' }), 'FR');
  assertEqual(codeForFeature({ ISO_A2: '-99', ADMIN: 'Norway', NAME: 'Norway' }), 'NO');
});

test('codeForFeature: a genuinely unmapped disputed territory returns null, never guessed', () => {
  assertEqual(codeForFeature({ ISO_A2: '-99', ADMIN: 'Kosovo', NAME: 'Kosovo' }), null);
  assertEqual(codeForFeature({ ISO_A2: '-99', ADMIN: 'Somaliland', NAME: 'Somaliland' }), null);
});

test('colorForCount: zero/falsy count has no color (caller applies its own no-data fill)', () => {
  assertEqual(colorForCount(0, 10), null);
  assertEqual(colorForCount(undefined, 10), null);
});

test('colorForCount: higher count (relative to max) is darker (lower lightness)', () => {
  const low = colorForCount(1, 10);
  const high = colorForCount(10, 10);
  const lightnessOf = (hsl) => Number(hsl.match(/(\d+)%\)$/)[1]);
  assert(lightnessOf(high) < lightnessOf(low));
});
