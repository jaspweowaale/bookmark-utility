// Lightweight, dependency-free chart rendering shared by both
// distributions. Pure DOM-building functions, same adapter-free pattern as
// foldertree.js/scanbar.js -- no chart library, no CDN, no network access;
// every shape renders from native SVG (donut) or plain div/CSS (bar).
//
// `groups` is src/groups.js's/src/analytics.js's shared shape: [{ key,
// label, count, entries }, ...]. onSelect(group) fires on ANY click -- a
// pie arc, a bar, or its legend entry -- per the Stage 3 requirement that
// every chart segment, bar, and legend entry is independently clickable.
// `labelFor(group)` lets the caller translate a bucket's language-neutral
// `key` to display text (src/analytics.js deliberately carries no i18n).

const PALETTE = [
  '#1a5fb4', '#2f8f3f', '#b06000', '#8a1fa2', '#b00020', '#007a7a',
  '#8a6d00', '#4a5568', '#c2185b', '#00897b', '#5e35b1', '#6d4c41',
];
function colorForIndex(i) { return PALETTE[i % PALETTE.length]; }

// Returns true if something was rendered, false if `groups` was empty
// (caller shows its own "no data" message in that case instead).
export function renderDonutChart(container, { groups, labelFor = (g) => g.label, onSelect }) {
  container.textContent = '';
  const total = groups.reduce((n, g) => n + g.count, 0);
  if (total === 0 || groups.length === 0) return false;

  const size = 200;
  const radius = 72;
  const strokeWidth = 32;
  const circumference = 2 * Math.PI * radius;

  const wrap = document.createElement('div');
  wrap.className = 'chart-donut-wrap';

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
  svg.setAttribute('class', 'chart-donut');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', labelFor(groups[0]));

  let offsetSoFar = 0;
  groups.forEach((g, i) => {
    const frac = g.count / total;
    const segLength = frac * circumference;
    const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    circle.setAttribute('cx', String(size / 2));
    circle.setAttribute('cy', String(size / 2));
    circle.setAttribute('r', String(radius));
    circle.setAttribute('fill', 'none');
    circle.setAttribute('stroke', colorForIndex(i));
    circle.setAttribute('stroke-width', String(strokeWidth));
    circle.setAttribute('stroke-dasharray', `${segLength} ${circumference - segLength}`);
    circle.setAttribute('stroke-dashoffset', String(-offsetSoFar));
    // Rotated so the first segment starts at 12 o'clock rather than SVG's
    // default 3 o'clock -- purely cosmetic.
    circle.setAttribute('transform', `rotate(-90 ${size / 2} ${size / 2})`);
    circle.setAttribute('class', 'chart-donut-segment');
    circle.setAttribute('tabindex', '0');
    circle.setAttribute('role', 'button');
    circle.setAttribute('aria-label', `${labelFor(g)}: ${g.count}`);
    circle.addEventListener('click', () => onSelect(g));
    circle.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(g); }
    });
    svg.appendChild(circle);
    offsetSoFar += segLength;
  });
  wrap.appendChild(svg);

  const centerLabel = document.createElement('div');
  centerLabel.className = 'chart-donut-center';
  centerLabel.textContent = String(total);
  wrap.appendChild(centerLabel);
  container.appendChild(wrap);

  container.appendChild(buildLegend(groups, labelFor, onSelect));
  return true;
}

export function renderBarChart(container, { groups, labelFor = (g) => g.label, onSelect }) {
  container.textContent = '';
  if (groups.length === 0) return false;
  const max = Math.max(...groups.map((g) => g.count), 1);
  const list = document.createElement('div');
  list.className = 'chart-bar-list';
  groups.forEach((g, i) => {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'chart-bar-row';
    row.setAttribute('aria-label', `${labelFor(g)}: ${g.count}`);

    const label = document.createElement('span');
    label.className = 'chart-bar-label';
    label.textContent = labelFor(g);
    row.appendChild(label);

    const track = document.createElement('span');
    track.className = 'chart-bar-track';
    const fill = document.createElement('span');
    fill.className = 'chart-bar-fill';
    fill.style.width = `${Math.max(2, Math.round((g.count / max) * 100))}%`;
    fill.style.background = colorForIndex(i);
    track.appendChild(fill);
    row.appendChild(track);

    const count = document.createElement('span');
    count.className = 'chart-bar-count';
    count.textContent = String(g.count);
    row.appendChild(count);

    row.addEventListener('click', () => onSelect(g));
    list.appendChild(row);
  });
  container.appendChild(list);
  return true;
}

function buildLegend(groups, labelFor, onSelect) {
  const legend = document.createElement('div');
  legend.className = 'chart-legend';
  groups.forEach((g, i) => {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'chart-legend-row';
    const swatch = document.createElement('span');
    swatch.className = 'chart-legend-swatch';
    swatch.style.background = colorForIndex(i);
    row.appendChild(swatch);
    const text = document.createElement('span');
    text.className = 'chart-legend-text';
    text.textContent = `${labelFor(g)} — ${g.count}`;
    row.appendChild(text);
    row.addEventListener('click', () => onSelect(g));
    legend.appendChild(row);
  });
  return legend;
}
