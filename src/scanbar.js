// Shared persistent scan-status bar -- the frog progress indicator, counts
// breakdown, elapsed timer, current-activity text and Stop Scan button.
// Built once per distribution (dashboard.js / portable-ui/app.js) against a
// container element that lives OUTSIDE any tab/step area that can be
// hidden, so it stays visible regardless of which tab is active or which
// workflow step is showing. Each caller owns its own scan-run state
// (testRunActive/stopRequested vs scanActive/scanStopRequested) and just
// calls the returned `update()` function on every progress tick; this
// module never reads or mutates that state itself.
//
// Three mutually-exclusive visual states, driven by `state.status`:
//   'scanning'  -- full frog progress bar + percent + Stop, extended across
//                  the row. Shown while a scan is actually running.
//   'stopped' / 'completed' -- the frog bar and Stop button are replaced by
//                  a single compact summary line (status word, counts,
//                  elapsed) plus a small dismiss ("x") control.
//   dismissed   -- the whole bar collapses via the `hidden` attribute,
//                  reclaiming its vertical space entirely, until the next
//                  scan starts (status 'scanning' always clears dismissal).
import { i18n } from './i18n.js';
import { scanPercent, formatElapsed } from './scanprogress.js';

// `state` passed to the returned update() is one of:
//   null -- idle: no scan has run yet this session. Bar is hidden.
//   { progress, status, activityUrl }
//     progress: a src/scanprogress.js createScanProgress() object
//     status: 'scanning' | 'stopped' | 'completed'
//     activityUrl: the URL currently in flight, or null
export function buildScanBar(container, { frogIconSrc, onStopClick }) {
  container.textContent = '';
  container.hidden = true;
  container.classList.add('scan-bar');
  let dismissed = false;

  // ---- running block: extended frog bar, percent + Stop flush right ----
  const progressBlock = document.createElement('div');
  progressBlock.className = 'frog-progress';

  const barRow = document.createElement('div');
  barRow.className = 'frog-progress-row';
  barRow.setAttribute('role', 'progressbar');
  barRow.setAttribute('aria-valuemin', '0');
  barRow.setAttribute('aria-valuemax', '100');

  const track = document.createElement('div');
  track.className = 'frog-progress-track';
  const fill = document.createElement('div');
  fill.className = 'frog-progress-fill';
  fill.style.width = '0%';
  // The frog image is a CHILD of the growing fill, anchored to its right
  // edge -- as the fill's own width animates, the frog moves continuously
  // with it for free (no separate position/transition to keep in sync),
  // rather than a disconnected icon that jumps across the interface.
  const frogImg = document.createElement('img');
  frogImg.className = 'frog-progress-frog';
  frogImg.src = frogIconSrc;
  frogImg.alt = '';
  fill.appendChild(frogImg);
  track.appendChild(fill);
  const percentLabel = document.createElement('span');
  percentLabel.className = 'frog-progress-percent';
  const stopBtn = document.createElement('button');
  stopBtn.type = 'button';
  stopBtn.className = 'scan-bar-stop';
  stopBtn.addEventListener('click', () => onStopClick());
  barRow.append(track, percentLabel, stopBtn);
  progressBlock.appendChild(barRow);

  const infoRow = document.createElement('div');
  infoRow.className = 'scan-bar-info';
  const statusEl = document.createElement('span');
  statusEl.className = 'scan-bar-status';
  const countsEl = document.createElement('span');
  countsEl.className = 'scan-bar-counts';
  const elapsedEl = document.createElement('span');
  elapsedEl.className = 'scan-bar-elapsed';
  const activityEl = document.createElement('span');
  activityEl.className = 'scan-bar-activity';
  infoRow.append(statusEl, countsEl, elapsedEl, activityEl);
  progressBlock.appendChild(infoRow);

  // ---- summary block: one compact line shown once a scan stops/completes ----
  const summaryRow = document.createElement('div');
  summaryRow.className = 'scan-summary-row';
  const summaryStatusEl = document.createElement('span');
  summaryStatusEl.className = 'scan-bar-status';
  const summaryCountsEl = document.createElement('span');
  summaryCountsEl.className = 'scan-bar-counts';
  const summaryElapsedEl = document.createElement('span');
  summaryElapsedEl.className = 'scan-bar-elapsed';
  const dismissBtn = document.createElement('button');
  dismissBtn.type = 'button';
  dismissBtn.className = 'scan-summary-dismiss';
  dismissBtn.textContent = '×';
  dismissBtn.title = i18n.t('scanDismiss');
  dismissBtn.setAttribute('aria-label', i18n.t('scanDismiss'));
  dismissBtn.addEventListener('click', () => {
    dismissed = true;
    container.hidden = true;
  });
  summaryRow.append(summaryStatusEl, summaryCountsEl, summaryElapsedEl, dismissBtn);

  container.append(progressBlock, summaryRow);

  function update(state) {
    if (!state) {
      container.hidden = true;
      return;
    }
    const running = state.status === 'scanning';
    if (running) dismissed = false;
    if (dismissed) {
      container.hidden = true;
      return;
    }
    container.hidden = false;
    container.dataset.status = state.status;
    progressBlock.hidden = !running;
    summaryRow.hidden = running;

    const p = state.progress;
    const pct = scanPercent(p);
    const issues = p.dead + p.failed + p.timedOut;
    container.dataset.issues = issues > 0 ? 'true' : 'false';

    let statusText;
    if (state.status === 'scanning') {
      statusText = i18n.t('scanStatusScanning');
    } else if (state.status === 'stopped') {
      statusText = i18n.t('scanStatusStopped', { done: i18n.number(p.done), total: i18n.number(p.total) });
    } else {
      statusText = issues > 0
        ? i18n.t('scanStatusCompletedIssues', { n: i18n.number(issues) })
        : i18n.t('scanStatusCompleted');
    }
    const countsText = i18n.t('scanCounts', {
      done: i18n.number(p.done),
      total: i18n.number(p.total),
      skipped: i18n.number(p.skipped),
      failed: i18n.number(p.failed),
      timedOut: i18n.number(p.timedOut),
    });
    const elapsedText = i18n.t('scanElapsed', { time: formatElapsed(Date.now() - p.startedAt) });

    if (running) {
      fill.style.width = `${pct}%`;
      barRow.setAttribute('aria-valuenow', String(pct));
      percentLabel.textContent = `${pct}%`;
      stopBtn.textContent = i18n.t('stop');
      statusEl.textContent = statusText;
      countsEl.textContent = countsText;
      elapsedEl.textContent = elapsedText;
      activityEl.textContent = state.activityUrl ? i18n.t('scanActivity', { url: state.activityUrl }) : '';
    } else {
      summaryStatusEl.textContent = statusText;
      summaryCountsEl.textContent = countsText;
      summaryElapsedEl.textContent = elapsedText;
    }
  }

  return update;
}
