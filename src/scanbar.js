// Shared persistent scan-status bar -- the frog progress indicator, counts
// breakdown, elapsed timer, current-activity text and Stop Scan button.
// Built once per distribution (dashboard.js / portable-ui/app.js) against a
// container element that lives OUTSIDE any tab/step area that can be
// hidden, so it stays visible regardless of which tab is active or which
// workflow step is showing. Each caller owns its own scan-run state
// (testRunActive/stopRequested vs scanActive/scanStopRequested) and just
// calls the returned `update()` function on every progress tick; this
// module never reads or mutates that state itself.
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

  const barRow = document.createElement('div');
  barRow.className = 'frog-progress';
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
  barRow.appendChild(track);
  barRow.appendChild(percentLabel);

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
  const stopBtn = document.createElement('button');
  stopBtn.type = 'button';
  stopBtn.className = 'scan-bar-stop';
  stopBtn.addEventListener('click', () => onStopClick());
  infoRow.append(statusEl, countsEl, elapsedEl, activityEl, stopBtn);

  container.append(barRow, infoRow);

  function update(state) {
    if (!state) {
      container.hidden = true;
      return;
    }
    container.hidden = false;
    container.dataset.status = state.status;

    const p = state.progress;
    const pct = scanPercent(p);
    fill.style.width = `${pct}%`;
    barRow.setAttribute('aria-valuenow', String(pct));
    percentLabel.textContent = `${pct}%`;

    stopBtn.textContent = i18n.t('stop');
    stopBtn.hidden = state.status !== 'scanning';

    const issues = p.dead + p.failed + p.timedOut;
    container.dataset.issues = issues > 0 ? 'true' : 'false';
    if (state.status === 'scanning') {
      statusEl.textContent = i18n.t('scanStatusScanning');
    } else if (state.status === 'stopped') {
      statusEl.textContent = i18n.t('scanStatusStopped', { done: i18n.number(p.done), total: i18n.number(p.total) });
    } else {
      statusEl.textContent = issues > 0
        ? i18n.t('scanStatusCompletedIssues', { n: i18n.number(issues) })
        : i18n.t('scanStatusCompleted');
    }

    countsEl.textContent = i18n.t('scanCounts', {
      done: i18n.number(p.done),
      total: i18n.number(p.total),
      skipped: i18n.number(p.skipped),
      failed: i18n.number(p.failed),
      timedOut: i18n.number(p.timedOut),
    });
    elapsedEl.textContent = i18n.t('scanElapsed', { time: formatElapsed(Date.now() - p.startedAt) });
    activityEl.textContent = state.activityUrl ? i18n.t('scanActivity', { url: state.activityUrl }) : '';
  }

  return update;
}
