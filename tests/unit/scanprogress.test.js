import { test, assert, assertEqual } from '../harness.js';
import { createScanProgress, recordScanResult, scanPercent, formatElapsed } from '../../src/scanprogress.js';

test('scanprogress: createScanProgress starts every counter at zero', () => {
  const p = createScanProgress(10);
  assertEqual(p.total, 10);
  assertEqual(p.done, 0);
  assertEqual(p.ok, 0);
  assertEqual(p.dead, 0);
  assertEqual(p.failed, 0);
  assertEqual(p.timedOut, 0);
  assertEqual(p.skipped, 0);
});

test('scanprogress: working/redirected count as ok', () => {
  const p = createScanProgress(2);
  recordScanResult(p, { classification: 'working' });
  recordScanResult(p, { classification: 'redirected' });
  assertEqual(p.ok, 2);
  assertEqual(p.done, 2);
});

test('scanprogress: not-found/gone count as dead', () => {
  const p = createScanProgress(2);
  recordScanResult(p, { classification: 'not-found' });
  recordScanResult(p, { classification: 'gone' });
  assertEqual(p.dead, 2);
});

test('scanprogress: skipped is tracked separately from a real failure', () => {
  const p = createScanProgress(1);
  recordScanResult(p, { classification: 'skipped' });
  assertEqual(p.skipped, 1);
  assertEqual(p.failed, 0);
  assertEqual(p.timedOut, 0);
});

test('scanprogress: a timed-out connection failure is split from any other failure', () => {
  const p = createScanProgress(3);
  recordScanResult(p, { classification: 'connection-failed', timedOut: true });
  recordScanResult(p, { classification: 'connection-failed', timedOut: false });
  recordScanResult(p, { classification: 'other-error' });
  assertEqual(p.timedOut, 1);
  assertEqual(p.failed, 2);
});

test('scanprogress: every bucket sums back to done', () => {
  const p = createScanProgress(5);
  recordScanResult(p, { classification: 'working' });
  recordScanResult(p, { classification: 'not-found' });
  recordScanResult(p, { classification: 'skipped' });
  recordScanResult(p, { classification: 'connection-failed', timedOut: true });
  recordScanResult(p, { classification: 'other-error' });
  assertEqual(p.ok + p.dead + p.failed + p.timedOut + p.skipped, p.done);
  assertEqual(p.done, 5);
});

test('scanPercent: rounds, and is 0 for a zero-total scan rather than dividing by zero', () => {
  const p = createScanProgress(3);
  assertEqual(scanPercent(p), 0);
  recordScanResult(p, { classification: 'working' });
  assertEqual(scanPercent(p), 33);
  assertEqual(scanPercent(createScanProgress(0)), 0);
});

test('formatElapsed: seconds-only under a minute, m:ss once a minute has passed', () => {
  assertEqual(formatElapsed(0), '0s');
  assertEqual(formatElapsed(3000), '3s');
  assertEqual(formatElapsed(59000), '59s');
  assertEqual(formatElapsed(60000), '1:00');
  assertEqual(formatElapsed(125000), '2:05');
});

test('formatElapsed: never negative even if called with a negative delta', () => {
  assert(formatElapsed(-50) === '0s');
});
