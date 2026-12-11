import { test, assert } from '../harness.js';
import { buildScanBar } from '../../src/scanbar.js';
import { createScanProgress, recordScanResult } from '../../src/scanprogress.js';

// Stage 5B: the scan bar has three mutually-exclusive visual states --
// running (full frog bar + Stop), summary (compact one-line result, shown
// on stop/completion), hidden (after dismiss, or before any scan ever
// ran). Real DOM required (query selectors on actual rendered elements),
// which is why this lives in the browser harness rather than a Node test.
function freshBar() {
  const container = document.createElement('div');
  document.body.appendChild(container);
  let stopClicked = false;
  const update = buildScanBar(container, {
    frogIconSrc: 'about:blank',
    onStopClick: () => { stopClicked = true; },
  });
  return { container, update, stopped: () => stopClicked };
}

test('scanbar: idle -- hidden before any update() call', () => {
  const { container } = freshBar();
  assert(container.hidden === true);
});

test('scanbar: running -- full frog bar visible, summary hidden, percent computed', () => {
  const { container, update } = freshBar();
  const progress = createScanProgress(4);
  update({ progress, status: 'scanning', activityUrl: 'https://example.com/' });
  assert(container.hidden === false);
  assert(container.dataset.status === 'scanning');
  assert(container.querySelector('.frog-progress').hidden === false);
  assert(container.querySelector('.scan-summary-row').hidden === true);
  assert(container.querySelector('.frog-progress-percent').textContent === '0%');
  assert(container.querySelector('.scan-bar-activity').textContent.includes('example.com'));

  recordScanResult(progress, { classification: 'working' });
  recordScanResult(progress, { classification: 'not-found' });
  update({ progress, status: 'scanning', activityUrl: null });
  assert(container.querySelector('.frog-progress-percent').textContent === '50%');
});

test('scanbar: stopped/completed -- collapses to a compact summary, no frog bar, no Stop button', () => {
  const { container, update } = freshBar();
  const progress = createScanProgress(2);
  update({ progress, status: 'scanning', activityUrl: null });
  update({ progress, status: 'stopped', activityUrl: null });
  assert(container.querySelector('.frog-progress').hidden === true);
  assert(container.querySelector('.scan-summary-row').hidden === false);
  assert(container.dataset.status === 'stopped');
  assert(container.querySelector('.scan-summary-row .scan-bar-status').textContent.length > 0);
});

test('scanbar: starting a new scan from the summary state returns to the full running bar', () => {
  const { container, update } = freshBar();
  update({ progress: createScanProgress(1), status: 'scanning', activityUrl: null });
  update({ progress: createScanProgress(1), status: 'completed', activityUrl: null });
  update({ progress: createScanProgress(2), status: 'scanning', activityUrl: null });
  assert(container.querySelector('.frog-progress').hidden === false);
  assert(container.querySelector('.scan-summary-row').hidden === true);
});

test('scanbar: dismiss collapses the whole bar, and it stays collapsed through repeat non-scanning updates', () => {
  const { container, update } = freshBar();
  const progress = createScanProgress(1);
  recordScanResult(progress, { classification: 'working' });
  update({ progress, status: 'completed', activityUrl: null });
  container.querySelector('.scan-summary-dismiss').click();
  assert(container.hidden === true);
  // A repeat update with the same non-scanning status must not resurrect it.
  update({ progress, status: 'completed', activityUrl: null });
  assert(container.hidden === true);
  // Only a fresh 'scanning' status clears the dismissal.
  update({ progress: createScanProgress(1), status: 'scanning', activityUrl: null });
  assert(container.hidden === false);
});

test('scanbar: Stop button is wired to onStopClick', () => {
  const { container, update, stopped } = freshBar();
  update({ progress: createScanProgress(1), status: 'scanning', activityUrl: null });
  container.querySelector('.scan-bar-stop').click();
  assert(stopped() === true);
});

test('scanbar: a null state hides the bar (idle reset)', () => {
  const { container, update } = freshBar();
  update({ progress: createScanProgress(1), status: 'scanning', activityUrl: null });
  update(null);
  assert(container.hidden === true);
});
