import { test, assert, assertEqual } from '../harness.js';
import { simpleStatus } from '../../src/simplelabels.js';

test('simpleStatus: no result yet', () => {
  assertEqual(simpleStatus(null).label, 'Not checked yet');
});

test('simpleStatus: GET-confirmed 404/410 is the only path to "Dead link — confirmed"', () => {
  assertEqual(simpleStatus({ classification: 'not-found', method: 'GET' }).label, 'Dead link — confirmed');
  assertEqual(simpleStatus({ classification: 'gone', method: 'GET' }).label, 'Dead link — confirmed');
});

test('simpleStatus: unconfirmed not-found (HEAD only) is never "Dead link — confirmed"', () => {
  assert(simpleStatus({ classification: 'not-found', method: 'HEAD' }).label !== 'Dead link — confirmed');
});

test('simpleStatus: working and redirected map plainly', () => {
  assertEqual(simpleStatus({ classification: 'working', method: 'HEAD' }).label, 'Working');
  assertEqual(simpleStatus({ classification: 'redirected', method: 'HEAD' }).label, 'Redirected');
});

test('simpleStatus: skipped (private/internal) is neither "Working" nor dead', () => {
  assertEqual(simpleStatus({ classification: 'skipped', method: 'none' }).label, 'Not checked');
});

test('simpleStatus: timeout, auth, rate-limit, and 5xx all say "Could not verify", never dead', () => {
  const cases = [
    { classification: 'connection-failed', method: 'GET', timedOut: true },
    { classification: 'other-error', method: 'GET', httpStatus: 401 },
    { classification: 'other-error', method: 'GET', httpStatus: 403 },
    { classification: 'other-error', method: 'GET', httpStatus: 429 },
    { classification: 'other-error', method: 'GET', httpStatus: 503 },
  ];
  for (const r of cases) {
    assertEqual(simpleStatus(r).label, 'Could not verify');
  }
});
