// Interactive world map renderer -- native SVG, no charting/mapping
// library, no CDN, no remote tiles. Geometry comes from the locally
// bundled, pre-simplified `src/data/ne_50m_admin0_countries.geojson`
// (Natural Earth, public domain -- see `src/data/NATURAL_EARTH_SOURCE.md`
// for the full source/license/processing record). Fetched once via a
// same-origin relative URL and cached in memory; never re-fetched, never
// requested from a remote host.
//
// `groups` is src/geography.js's geographyDistribution() shape --
// [{ key: ISO_A2 (or 'unknown'), label, count, entries }, ...]. Every
// country path whose code matches a group with entries is shaded by
// count and clickable; every other path (no bookmark evidence) renders as
// a neutral, non-clickable "no data" shape -- the map never implies more
// geographical knowledge than the domain-association evidence actually
// supports.

let cachedGeoJson = null;
let fetchPromise = null;

export function loadWorldGeoJson(url) {
  if (cachedGeoJson) return Promise.resolve(cachedGeoJson);
  if (!fetchPromise) {
    fetchPromise = fetch(url).then((r) => r.json()).then((data) => {
      cachedGeoJson = data;
      return data;
    });
  }
  return fetchPromise;
}

// Known Natural Earth data quirks this project works around -- see
// src/data/NATURAL_EARTH_SOURCE.md for why each of these exists. Not a
// political statement: this only resolves a feature to the SAME code
// src/geography.js already assigns that territory's ccTLD to.
const ISO_ALIASES = { 'CN-TW': 'TW' };
const NAME_FALLBACK = { france: 'FR', norway: 'NO' };

// Resolves a GeoJSON feature's properties to this project's country code
// (matching src/geography.js's COUNTRY_TLDS codes), or null if the
// territory has no reliable mapping (disputed/unassigned territories with
// no ccTLD of their own -- rendered as neutral "no data" shapes, never
// force-matched).
export function codeForFeature(props) {
  const code = props.ISO_A2;
  if (code && code !== '-99') return ISO_ALIASES[code] || code;
  const name = (props.ADMIN || props.NAME || '').toLowerCase();
  return NAME_FALLBACK[name] || null;
}

export const PROJECTION_WIDTH = 800;
export const PROJECTION_HEIGHT = 400;

// Plain equirectangular projection (lon/lat -> x/y) -- intentionally the
// simplest possible projection, not a library: good enough for a small
// analytics-panel world map, no claim of cartographic precision beyond
// what the Natural Earth source itself already carries.
export function project([lon, lat]) {
  const x = ((lon + 180) / 360) * PROJECTION_WIDTH;
  const y = ((90 - lat) / 180) * PROJECTION_HEIGHT;
  return [x, y];
}

function ringToPath(ring) {
  return ring.map((pt, i) => `${i === 0 ? 'M' : 'L'}${project(pt).join(',')}`).join(' ') + ' Z';
}

export function geometryToPath(geometry) {
  if (geometry.type === 'Polygon') return geometry.coordinates.map(ringToPath).join(' ');
  if (geometry.type === 'MultiPolygon') return geometry.coordinates.map((poly) => poly.map(ringToPath).join(' ')).join(' ');
  return '';
}

// Light-to-dark blue scale by count, relative to the largest known
// country's count (never counting 'unknown', which has no fixed shape of
// its own on the map). Returns null for zero/no data -- caller applies
// its own neutral "no data" fill for that case instead.
export function colorForCount(count, max) {
  if (!count) return null;
  const t = max > 0 ? count / max : 0;
  const lightness = 85 - t * 50;
  return `hsl(210, 70%, ${lightness}%)`;
}

// container: the block element to render into. geoJsonUrl: relative URL
// to the bundled dataset (each distribution supplies its own correct
// relative path). groups: geographyDistribution()'s output. onSelect(g)
// fires on a country click -- same callback shape every other chart in
// this project uses. Returns immediately (rendering the toolbar/svg
// shell and zoom/pan wiring synchronously); country paths are added once
// the (cached-after-first-call) geoJSON fetch resolves.
export function renderWorldMap(container, { geoJsonUrl, groups, onSelect, noDataLabel = 'No data' }) {
  container.textContent = '';
  const wrap = document.createElement('div');
  wrap.className = 'worldmap-wrap';

  const toolbar = document.createElement('div');
  toolbar.className = 'worldmap-toolbar';
  const zoomInBtn = document.createElement('button');
  zoomInBtn.type = 'button';
  zoomInBtn.className = 'worldmap-btn';
  zoomInBtn.textContent = '+';
  zoomInBtn.setAttribute('aria-label', 'Zoom in');
  const zoomOutBtn = document.createElement('button');
  zoomOutBtn.type = 'button';
  zoomOutBtn.className = 'worldmap-btn';
  zoomOutBtn.textContent = '−';
  zoomOutBtn.setAttribute('aria-label', 'Zoom out');
  const resetBtn = document.createElement('button');
  resetBtn.type = 'button';
  resetBtn.className = 'worldmap-btn';
  resetBtn.textContent = '⟲';
  resetBtn.setAttribute('aria-label', 'Reset view');
  toolbar.append(zoomInBtn, zoomOutBtn, resetBtn);
  wrap.appendChild(toolbar);

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${PROJECTION_WIDTH} ${PROJECTION_HEIGHT}`);
  svg.setAttribute('class', 'worldmap-svg');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'World map, bookmark counts by country');
  wrap.appendChild(svg);
  container.appendChild(wrap);

  let viewBox = { x: 0, y: 0, w: PROJECTION_WIDTH, h: PROJECTION_HEIGHT };
  function applyViewBox() { svg.setAttribute('viewBox', `${viewBox.x} ${viewBox.y} ${viewBox.w} ${viewBox.h}`); }
  function zoomBy(factor, cx, cy) {
    const newW = Math.max(40, Math.min(PROJECTION_WIDTH, viewBox.w * factor));
    const newH = newW * (PROJECTION_HEIGHT / PROJECTION_WIDTH);
    const px = cx != null ? cx : viewBox.x + viewBox.w / 2;
    const py = cy != null ? cy : viewBox.y + viewBox.h / 2;
    viewBox = {
      x: px - ((px - viewBox.x) * newW) / viewBox.w,
      y: py - ((py - viewBox.y) * newH) / viewBox.h,
      w: newW,
      h: newH,
    };
    applyViewBox();
  }
  zoomInBtn.addEventListener('click', () => zoomBy(0.8));
  zoomOutBtn.addEventListener('click', () => zoomBy(1.25));
  resetBtn.addEventListener('click', () => {
    viewBox = { x: 0, y: 0, w: PROJECTION_WIDTH, h: PROJECTION_HEIGHT };
    applyViewBox();
  });

  svg.addEventListener('wheel', (e) => {
    e.preventDefault();
    const rect = svg.getBoundingClientRect();
    const px = viewBox.x + ((e.clientX - rect.left) / rect.width) * viewBox.w;
    const py = viewBox.y + ((e.clientY - rect.top) / rect.height) * viewBox.h;
    zoomBy(e.deltaY > 0 ? 1.15 : 0.87, px, py);
  }, { passive: false });

  // Drag-to-pan. `didDrag` (beyond a small pixel threshold) suppresses the
  // native click a mouseup still fires on whatever path is under the
  // cursor -- without this, panning across a country would also
  // "accidentally" select it.
  let dragStart = null;
  let didDrag = false;
  svg.addEventListener('mousedown', (e) => {
    dragStart = { x: e.clientX, y: e.clientY, vb: { ...viewBox } };
    didDrag = false;
  });
  window.addEventListener('mousemove', (e) => {
    if (!dragStart) return;
    const rect = svg.getBoundingClientRect();
    const dxPx = e.clientX - dragStart.x;
    const dyPx = e.clientY - dragStart.y;
    if (Math.hypot(dxPx, dyPx) > 3) didDrag = true;
    const dx = (dxPx / rect.width) * dragStart.vb.w;
    const dy = (dyPx / rect.height) * dragStart.vb.h;
    viewBox = { ...dragStart.vb, x: dragStart.vb.x - dx, y: dragStart.vb.y - dy };
    applyViewBox();
  });
  window.addEventListener('mouseup', () => { dragStart = null; });

  const groupByCode = new Map(groups.map((g) => [g.key, g]));
  const max = Math.max(0, ...groups.filter((g) => g.key !== 'unknown').map((g) => g.count));

  loadWorldGeoJson(geoJsonUrl).then((geo) => {
    for (const feature of geo.features) {
      const code = codeForFeature(feature.properties);
      const group = code ? groupByCode.get(code) : null;
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', geometryToPath(feature.geometry));
      path.setAttribute('class', 'worldmap-country' + (group ? ' worldmap-country-clickable' : ''));
      const fill = group ? colorForCount(group.count, max) : null;
      // Inline style, not setAttribute('fill', ...): an SVG presentation
      // attribute sits in the lowest-priority "presentation hints" origin,
      // so a plain CSS class rule for .worldmap-country's own default fill
      // (dashboard.css/style.css) was silently overriding every computed
      // per-country color -- confirmed directly (computed fill equalled
      // the CSS default even though the attribute held the right hsl()
      // value). Inline style always wins over a class selector, fixing it
      // with no CSS change needed.
      if (fill) path.style.fill = fill;
      const label = `${feature.properties.NAME}${group ? `: ${group.count}` : ` (${noDataLabel})`}`;
      path.setAttribute('aria-label', label);
      const titleEl = document.createElementNS('http://www.w3.org/2000/svg', 'title');
      titleEl.textContent = label;
      path.appendChild(titleEl);
      if (group) {
        path.setAttribute('tabindex', '0');
        path.setAttribute('role', 'button');
        path.addEventListener('click', () => { if (!didDrag) onSelect(group); });
        path.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(group); }
        });
      }
      svg.appendChild(path);
    }
  });

  return wrap;
}
