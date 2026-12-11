// Portable prototype frontend. Imports the SAME shared engine modules the
// browser extension uses, unchanged — only the two narrow adapter points
// (http probe, storage backend) are reconfigured to talk to the local Go
// backend instead of chrome.* APIs. See src/linktest.js's setHttpProbe()
// and src/storage.js's setStorageBackend() for why this is safe: every
// classification/duplicate/import-export rule stays in these same files.
import { findDuplicates } from '../src/duplicates.js';
import * as linktest from '../src/linktest.js';
import * as importexport from '../src/importexport.js';
import { simpleStatus } from '../src/simplelabels.js';
import * as storage from '../src/storage.js';
import { renderDonationFooter } from '../src/donation.js';
import { renderAbout } from '../src/about.js';
import * as foldertree from '../src/foldertree.js';
import { i18n } from '../src/i18n.js';
import { createScanProgress, recordScanResult } from '../src/scanprogress.js';
import { buildScanBar } from '../src/scanbar.js';
import { uniqueUrlGroups, formatUrlsList, formatTitlesAndUrlsList } from '../src/groups.js';
import {
  domainExtensionDistribution, registeredDomainDistribution, subdomainDistribution,
  topDomains, healthDistribution, duplicateDistribution, folderSizeDistribution,
  schemeDistribution, uniqueUrlCount, distinctDomainCount, capGroups,
} from '../src/analytics.js';
import { renderDonutChart, renderBarChart } from '../src/charts.js';
import { geographyDistribution } from '../src/geography.js';
import { renderWorldMap } from '../src/worldmap.js';
import { categoryDistribution, effectiveCategory, allCategoryOptions } from '../src/categories.js';

const STATUS_KEYS = {
  working: 'working',
  redirected: 'redirected',
  'not-found': 'notFound',
  gone: 'gone',
  'other-error': 'otherError',
  'connection-failed': 'connectionFailed',
  skipped: 'skipped',
  untested: 'untested',
};
const statusLabel = (classification) => i18n.t(STATUS_KEYS[classification] || 'untested');

const MANUAL_KEYS = { unverified: 'manualUnverified', ok: 'manualOk', broken: 'manualBroken' };
const manualLabel = (state) => i18n.t(MANUAL_KEYS[state] || 'manualUnverified');

const SESSION_TOKEN = window.__SESSION_TOKEN__;
const el = (id) => document.getElementById(id);

async function apiCall(path, body, signal) {
  const resp = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Session-Token': SESSION_TOKEN },
    body: JSON.stringify(body),
    signal,
  });
  if (!resp.ok) throw new Error(`${path} -> HTTP ${resp.status}`);
  return resp.json();
}

// --- Adapter 1: networking. Same result shape testOneUrl() already expects
// from the browser's fetch() — only the transport changes. ---
// stopSignal (optional) is the shared AbortSignal runLinkTests creates per
// run; wiring it into this fetch() is what lets Stop Scan actually cancel
// an in-flight request to the local backend instead of waiting out
// whatever the Go side's own timeoutMs enforcement was going to do anyway
// (found 2026-12-05: this adapter previously ignored any stop signal
// entirely, so the JS side's own wait kept blocking until the full
// timeout elapsed regardless of Stop being clicked).
async function goHttpProbe(url, method, timeoutMs, stopSignal) {
  const start = performance.now();
  try {
    return await apiCall('/api/probe', { url, method, timeoutMs }, stopSignal);
  } catch (err) {
    return {
      ok: false,
      timedOut: false,
      stoppedByUser: !!stopSignal && stopSignal.aborted,
      message: `local backend unreachable: ${err.message}`,
      responseTimeMs: Math.round(performance.now() - start),
    };
  }
}
linktest.setHttpProbe(goHttpProbe);

// --- Adapter 2: storage. Persists beside the executable, not inside
// whichever browser happens to be displaying this page. ---
storage.setStorageBackend({
  put: (storeName, record) => apiCall('/api/storage/put', { store: storeName, record }),
  get: (storeName, key) => apiCall('/api/storage/get', { store: storeName, key }),
  getAll: (storeName) => apiCall('/api/storage/getAll', { store: storeName }),
  delete: (storeName, key) => apiCall('/api/storage/delete', { store: storeName, key }),
  clear: (storeName) => apiCall('/api/storage/clear', { store: storeName }),
});

// `originalImportedTree`: pristine snapshot taken at import time, NEVER
// mutated afterward -- the only thing "Export Original (All)" ever reads,
// so it always reflects the complete original collection regardless of any
// deletion made to the working collection below.
// `workingTree`: the mutable "working collection" (folders AND bookmarks,
// carrying id/parentId for structural reconstruction) -- Delete
// Selected/Undo Deletion are the only things that ever splice this array.
// The cleaning/scan/duplicate UI never reads either tree directly; it only
// ever sees `bookmarkEntries` (the bookmark-only subset of `workingTree`),
// same split the browser extension's `flatEntries`/`bookmarkEntries`
// already use.
let originalImportedTree = [];
let workingTree = [];
let bookmarkEntries = [];
let resultsByUrl = {};
let manualVerificationByUrl = {};
let categoryAssignmentsById = {}; // { [bookmarkId]: { id, category, assignedAt } } -- manual website-activity-category overrides, see src/categories.js's effectiveCategory()
let categoryCustomEditingId = null; // id of the single row currently showing the "Other..." custom-category text input, or null
let duplicateGroups = [];
let duplicateCountByUrl = new Map();
let uiMode = 'simple'; // never persisted — every load starts Simple, same rule as the browser extension
let searchQuery = '';
let scanStopRequested = false;
let scanActive = false;
let selectedFolder = null; // folder node {id, parentId, title, fullPath, children}, or null for "all" -- id is the stable identifier this is keyed by; title/path are never used for matching
let selectedBranchFolderIds = null; // Set of folder ids in the selected folder's own branch (itself + every descendant folder), or null when nothing is selected; see recomputeSelectedBranchFolderIds()
let folderNodes = [];
let collapsedFolderKeys = new Set(); // collapsed by default -- reseeded on every fresh import
let editingEntryId = null; // id of the single row currently in edit mode, or null
let sortColumn = null; // null | 'title' | 'folder' | 'url' | 'status' | 'manual'
let sortDirection = null; // null | 'asc' | 'desc' -- table display order only, see renderResultsTable()
let pendingLanguage = null; // a language change requested while busy (scan/edit) -- applied once idle, see maybeApplyPendingLanguage()
let scanProgress = null; // current src/scanprogress.js state object for the in-progress/last-finished scan, or null before any scan has run
let scanActivityUrl = null; // URL most recently dispatched (not yet necessarily completed), for the scan bar's "currently checking" line
let scanTickInterval = null; // re-renders the scan bar's elapsed-time text on a timer, since onResult alone can go quiet for seconds on a slow/hung request
let updateScanBar = null; // set once in boot() by buildScanBar()

// --- Stage 2: interactive statistics / shared groups (mirrors dashboard.js) ---
let activeGroup = null; // { type: 'folder'|'url'|'duplicate', key, label, ids: Set<string>|null } | null
let groupListView = null; // null | 'uniqueUrls' | 'duplicates' -- portable has no top-level "Folders" stat tile (the sidebar tree already is that entry point), so only the two flat-partition pickers apply here

// A scan in progress or an in-progress row edit are the only states where
// swapping every rendered string mid-action could plausibly confuse or
// interrupt something the user is doing. Rather than block the control,
// the requested language is queued and applied automatically the moment
// the blocking state ends -- no reload, no data loss, per
// LOCALIZATION_PLAN.md step 3. Mirrors dashboard.js's isBusy()/
// maybeApplyPendingLanguage(), adapted to this file's own busy signals
// (no custom modal here, so no overlay check is needed).
function isBusy() {
  return scanActive || editingEntryId !== null;
}

function maybeApplyPendingLanguage() {
  if (pendingLanguage !== null && !isBusy()) {
    const value = pendingLanguage;
    pendingLanguage = null;
    applyLanguage(value);
  }
}

async function applyLanguage(value) {
  if (isBusy()) {
    pendingLanguage = value;
    el('progress').textContent = i18n.t('languageChangeDeferred');
    return;
  }
  i18n.setLanguage(value);
  el('languageSelect').value = value;
  document.documentElement.lang = i18n.language;
  await storage.setSetting('language', value);
  applyStaticI18n();
  applyMode();
  renderCounters();
  renderAnalyticsSubnav();
  renderAnalytics();
  renderFolderTree();
  renderGroupHeader();
  renderGroupListPanel();
  renderResultsTable();
  renderDuplicates();
  renderCollectionStatus();
  renderActionBar();
  renderDonationFooter(document.getElementById('donationFooter'));
  renderAbout(el('aboutDialog'), { logoSrc: '/icons/icon128.png' });
}

// Applies the current language to every element carrying a data-i18n*
// attribute -- the static markup in portable-ui/index.html. Dynamically-
// built rows call i18n.t() directly at construction time instead; this
// only ever touches the static shell.
function applyStaticI18n() {
  for (const node of document.querySelectorAll('[data-i18n]')) node.textContent = i18n.t(node.dataset.i18n);
  for (const node of document.querySelectorAll('[data-i18n-placeholder]')) node.placeholder = i18n.t(node.dataset.i18nPlaceholder);
  for (const node of document.querySelectorAll('[data-i18n-title]')) node.title = i18n.t(node.dataset.i18nTitle);
}

// Text/number shown in each sortable column, keyed the same way as
// sortColumn, so the single comparator below can order by whichever header
// was clicked. http/time return numbers (missing data sorts first, via -1)
// so the numeric comparator in renderResultsTable orders them correctly
// instead of comparing "100" < "99" as strings.
function sortKeyFor(column, entry) {
  const result = resultsByUrl[entry.url] || null;
  switch (column) {
    case 'title': return entry.title;
    case 'folder': return entry.path && entry.path.length ? entry.path.join(' / ') : i18n.t('root');
    case 'url': return entry.url;
    case 'status': return displayStatusText(result);
    case 'manual': return displayManualText(manualVerificationByUrl[entry.url] || null);
    case 'category': return categoryLabel(effectiveCategory(entry, categoryAssignmentsById));
    case 'http': return result && result.httpStatus != null ? result.httpStatus : -1;
    case 'time': return result && result.responseTimeMs != null ? result.responseTimeMs : -1;
    default: return '';
  }
}
const NUMERIC_SORT_COLUMNS = new Set(['http', 'time']);
// Title/Folder/URL/Status/Manual were always sortable; http/time/category
// are new "meaningful data column" sort targets added this stage (method/
// dup? stay unsortable -- low-cardinality flags, not useful to order by).
const SORTABLE_COLUMNS = ['title', 'folder', 'url', 'status', 'http', 'time', 'manual', 'category'];

function displayStatusText(result) {
  if (uiMode === 'simple') return simpleStatus(result).label;
  return statusLabel(result ? result.classification : 'untested');
}

// Mirrors the label shown in the Manual <select>, so sorting matches what
// the user sees there, same reasoning as displayStatusText() above.
function displayManualText(manual) {
  return manualLabel(manual ? manual.state : 'unverified');
}

function rebuildFolderTree() {
  folderNodes = foldertree.buildFolderTree(workingTree);
  collapsedFolderKeys = new Set(foldertree.allFolderKeys(folderNodes));
  selectedFolder = null;
  selectedBranchFolderIds = null;
}

// The folder sidebar IS the "Folders" group entry point in the portable UI
// (there is no separate top-level stat tile for it, unlike the extension) --
// selecting a folder here sets the same unified activeGroup the Unique
// URLs/Duplicate groups pickers use, so the group header bar and "Select
// Entire Group"/copy/backup all behave identically regardless of which kind
// of group is active.
function selectFolder(node) {
  selectedFolder = node;
  recomputeSelectedBranchFolderIds();
  closeRenameFolderRow();
  updateFolderActionButtons();
  if (node) collapsedFolderKeys.delete(node.key);
  activeGroup = node ? { type: 'folder', key: node.id, label: node.title, ids: null } : null;
  groupListView = null;
  renderFolderTree();
  renderGroupHeader();
  renderGroupListPanel();
  renderResultsTable();
}

function renderFolderTree() {
  foldertree.renderFolderTree(el('folderTree'), {
    nodes: folderNodes,
    selectedId: selectedFolder ? selectedFolder.id : null,
    collapsedKeys: collapsedFolderKeys,
    onSelect: selectFolder,
    onToggle: (key) => {
      if (collapsedFolderKeys.has(key)) collapsedFolderKeys.delete(key);
      else collapsedFolderKeys.add(key);
      renderFolderTree();
    },
  });
}

// Recomputes which folder ids count as "inside the current selection" --
// the selected folder itself plus every descendant folder, by id, never
// by name/path (so two folders sharing a title, anywhere, are never
// conflated). Reused as-is for branch export (collectBranch returns the
// full entries; this just keeps the folder-id subset for the cheap
// per-row matchesFolder() check below).
function recomputeSelectedBranchFolderIds() {
  selectedBranchFolderIds = selectedFolder
    ? new Set(foldertree.collectBranch(workingTree, selectedFolder.id).filter((e) => e.isFolder).map((e) => e.id))
    : null;
}

function closeRenameFolderRow() {
  el('renameFolderRow').hidden = true;
}

function updateFolderActionButtons() {
  el('btnRenameFolder').disabled = !selectedFolder;
  el('btnExportFolderHtml').disabled = !selectedFolder;
}

function matchesFolder(entry) {
  return !selectedFolder || selectedBranchFolderIds.has(entry.parentId);
}

// Mirrors dashboard.js's matchesActiveGroup()/getGroupMemberIds()/
// getSelectionOrGroupEntries()/showAllBookmarks()/openGroupListView()/
// enterUrlGroup() -- same shared-group concept, same semantics, adapted to
// this file's own state names (workingTree/bookmarkEntries instead of
// flatEntries/bookmarkEntries, no modal helpers).
function matchesActiveGroup(entry) {
  if (!activeGroup) return true;
  if (activeGroup.type === 'folder') return matchesFolder(entry);
  return activeGroup.ids.has(entry.id);
}

function getGroupMemberIds() {
  if (!activeGroup) return bookmarkEntries.map((e) => e.id);
  if (activeGroup.type === 'folder') return bookmarkEntries.filter(matchesFolder).map((e) => e.id);
  return [...activeGroup.ids];
}

function getSelectionOrGroupEntries() {
  if (selectedIds.size > 0) return bookmarkEntries.filter((e) => selectedIds.has(e.id));
  const memberIds = new Set(getGroupMemberIds());
  return bookmarkEntries.filter((e) => memberIds.has(e.id));
}

function showAllBookmarks() {
  selectedFolder = null;
  recomputeSelectedBranchFolderIds();
  closeRenameFolderRow();
  updateFolderActionButtons();
  activeGroup = null;
  groupListView = null;
  renderFolderTree();
  renderGroupHeader();
  renderGroupListPanel();
  renderResultsTable();
}

function openGroupListView(view) {
  groupListView = view;
  renderGroupListPanel();
}

function enterUrlGroup(type, key, label, entries) {
  selectedFolder = null;
  recomputeSelectedBranchFolderIds();
  closeRenameFolderRow();
  updateFolderActionButtons();
  activeGroup = { type, key, label, ids: new Set(entries.map((e) => e.id)) };
  groupListView = null;
  renderFolderTree();
  renderGroupHeader();
  renderGroupListPanel();
  renderResultsTable();
}

function renderGroupHeader() {
  updateScanButton();
  const bar = el('groupHeaderBar');
  if (!bar) return;
  if (!activeGroup) {
    bar.hidden = true;
    bar.textContent = '';
    return;
  }
  bar.hidden = false;
  bar.textContent = '';
  const count = activeGroup.type === 'folder' ? bookmarkEntries.filter(matchesFolder).length : activeGroup.ids.size;
  const label = document.createElement('span');
  label.className = 'group-header-label';
  label.textContent = i18n.t('groupViewing', { name: activeGroup.label, count: i18n.number(count) });
  bar.appendChild(label);
  if (activeGroup.source === 'analytics') {
    const backToAnalyticsBtn = document.createElement('button');
    backToAnalyticsBtn.type = 'button';
    backToAnalyticsBtn.textContent = i18n.t('analyticsBackToAnalytics');
    backToAnalyticsBtn.addEventListener('click', returnToAnalytics);
    bar.appendChild(backToAnalyticsBtn);
  }
  const backBtn = document.createElement('button');
  backBtn.type = 'button';
  backBtn.textContent = i18n.t('backToAllBookmarks');
  backBtn.addEventListener('click', showAllBookmarks);
  bar.appendChild(backBtn);
}

function groupListItemRow(label, count, onClick) {
  const row = document.createElement('div');
  row.className = 'group-list-item';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'group-list-link';
  btn.textContent = label;
  btn.addEventListener('click', onClick);
  row.appendChild(btn);
  const countSpan = document.createElement('span');
  countSpan.className = 'group-list-count';
  countSpan.textContent = i18n.number(count);
  row.appendChild(countSpan);
  return row;
}

function renderUrlGroupListPanel(panel, type, groups) {
  const list = document.createElement('div');
  list.className = 'group-list';
  for (const g of groups) {
    const row = groupListItemRow(g.key, g.count, () => enterUrlGroup(type, g.key, g.key, g.entries));
    list.appendChild(row);
  }
  if (groups.length === 0) {
    const empty = document.createElement('p');
    empty.textContent = i18n.t('noGroups');
    list.appendChild(empty);
  }
  panel.appendChild(list);
}

function renderGroupListPanel() {
  const panel = el('groupListPanel');
  const normal = el('normalResultsView');
  if (!panel || !normal) return;
  panel.textContent = '';
  if (!groupListView) {
    panel.hidden = true;
    normal.hidden = false;
    return;
  }
  panel.hidden = false;
  normal.hidden = true;
  if (groupListView === 'uniqueUrls') {
    renderUrlGroupListPanel(panel, 'url', uniqueUrlGroups(bookmarkEntries));
  } else if (groupListView === 'duplicates') {
    renderUrlGroupListPanel(panel, 'duplicate', duplicateGroups.map((g) => ({ key: g.url, count: g.entries.length, entries: g.entries })));
  }
}

/* ---------------- Stage 3: interactive analytics (mirrors dashboard.js) ---------------- */

const ANALYTICS_LABEL_KEYS = {
  'special:ip': 'analyticsKindIp',
  'special:localhost': 'analyticsKindLocalhost',
  'special:private': 'analyticsKindPrivate',
  'special:unsupported-scheme': 'analyticsKindUnsupportedScheme',
  working: 'working', redirected: 'redirected', skipped: 'skipped', untested: 'untested',
  'dead-confirmed': 'deadConfirmed', 'could-not-verify': 'couldNotVerify',
  unique: 'analyticsDupUnique', 'copies-2': 'analyticsDupCopies2', 'copies-3': 'analyticsDupCopies3', 'copies-4-plus': 'analyticsDupCopies4Plus',
  '1-5': 'analyticsFolderSize1to5', '6-20': 'analyticsFolderSize6to20', '21-50': 'analyticsFolderSize21to50', '50+': 'analyticsFolderSize50plus',
  https: 'analyticsSchemeHttps', http: 'analyticsSchemeHttp', other: 'analyticsSchemeOther',
  '(none)': 'analyticsNoneLabel', '(other)': 'analyticsOtherLabel',
};
function analyticsGroupLabel(group) {
  const i18nKey = ANALYTICS_LABEL_KEYS[group.key];
  return i18nKey ? i18n.t(i18nKey) : String(group.key);
}

const CATEGORY_LABEL_KEYS = {
  technology: 'categoryTechnology', news: 'categoryNews', shopping: 'categoryShopping',
  education: 'categoryEducation', entertainment: 'categoryEntertainment', finance: 'categoryFinance',
  travel: 'categoryTravel', sports: 'categorySports', government: 'categoryGovernment',
  socialMedia: 'categorySocialMedia', business: 'categoryBusiness', unclassified: 'categoryUnclassified',
  '(other)': 'analyticsOtherLabel',
};
function categoryLabel(key) {
  const i18nKey = CATEGORY_LABEL_KEYS[key];
  return i18nKey ? i18n.t(i18nKey) : String(key);
}

function geoLabel(group) {
  if (group.key === 'unknown') return i18n.t('geoUnknown');
  if (group.key === '(other)') return i18n.t('analyticsOtherLabel');
  return group.label;
}

// Each section carries a `group` tag matching the approved Stage 5A
// sub-nav (Overview/Domains/Geography/Categories) -- renderAnalytics()
// filters by the active group and shows only one at a time. The sections
// themselves (compute/chart/labelFor) are unchanged; this is purely a
// display-grouping addition, no analytics engine changes. Mirrors
// dashboard.js's identical grouping.
const ANALYTICS_SECTIONS = [
  { type: 'domainExt', group: 'domains', titleKey: 'analyticsDomainExt', chart: 'donut', compute: (ctx) => capGroups(domainExtensionDistribution(ctx.bookmarkEntries), 8) },
  { type: 'registeredDomain', group: 'domains', titleKey: 'analyticsRegisteredDomain', chart: 'bar', compute: (ctx) => capGroups(registeredDomainDistribution(ctx.bookmarkEntries), 12) },
  { type: 'subdomain', group: 'domains', titleKey: 'analyticsSubdomain', chart: 'donut', compute: (ctx) => capGroups(subdomainDistribution(ctx.bookmarkEntries), 8) },
  { type: 'topDomains', group: 'domains', titleKey: 'analyticsTopDomains', chart: 'bar', compute: (ctx) => topDomains(ctx.bookmarkEntries).slice(0, 10) },
  { type: 'health', group: 'overview', titleKey: 'analyticsHealth', chart: 'donut', compute: (ctx) => healthDistribution(ctx.bookmarkEntries, ctx.resultsByUrl) },
  { type: 'duplicates', group: 'overview', titleKey: 'analyticsDuplicates', chart: 'donut', compute: (ctx) => duplicateDistribution(ctx.bookmarkEntries, ctx.duplicateGroups) },
  { type: 'folderSize', group: 'overview', titleKey: 'analyticsFolderSize', chart: 'bar', compute: (ctx) => folderSizeDistribution(ctx.bookmarkEntries, ctx.workingTree) },
  { type: 'scheme', group: 'overview', titleKey: 'analyticsScheme', chart: 'donut', compute: (ctx) => schemeDistribution(ctx.bookmarkEntries) },
  {
    type: 'geography', group: 'geography', titleKey: 'analyticsGeography', chart: 'map', noteKey: 'analyticsGeographyNote',
    compute: (ctx) => geographyDistribution(ctx.bookmarkEntries),
    listCompute: (groups) => capGroups(groups, 20),
    labelFor: (g, total) => i18n.t('geoRowLabel', { name: geoLabel(g), percent: total ? Math.round((g.count / total) * 100) : 0 }),
  },
  {
    type: 'category', group: 'categories', titleKey: 'analyticsCategory', chart: 'donut',
    compute: (ctx) => capGroups(categoryDistribution(ctx.bookmarkEntries, ctx.categoryAssignmentsById), 10),
    labelFor: (g) => categoryLabel(g.key),
  },
];
const ANALYTICS_SUBNAV_GROUPS = [
  { key: 'overview', labelKey: 'analyticsSubnavOverview' },
  { key: 'domains', labelKey: 'analyticsSubnavDomains' },
  { key: 'geography', labelKey: 'analyticsSubnavGeography' },
  { key: 'categories', labelKey: 'analyticsSubnavCategories' },
];
let analyticsSubnavActive = 'overview';

function renderAnalyticsSubnav() {
  const nav = el('analyticsSubnav');
  if (!nav) return;
  nav.textContent = '';
  for (const g of ANALYTICS_SUBNAV_GROUPS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.classList.toggle('active', g.key === analyticsSubnavActive);
    btn.textContent = i18n.t(g.labelKey);
    btn.addEventListener('click', () => {
      analyticsSubnavActive = g.key;
      renderAnalyticsSubnav();
      renderAnalytics();
    });
    nav.appendChild(btn);
  }
}

function renderAnalytics() {
  const container = el('analyticsPanels');
  if (!container) return;
  container.textContent = '';
  if (bookmarkEntries.length === 0) {
    const empty = document.createElement('p');
    empty.textContent = i18n.t('analyticsNoData');
    container.appendChild(empty);
    return;
  }
  const ctx = { bookmarkEntries, resultsByUrl, duplicateGroups, workingTree, categoryAssignmentsById };
  for (const section of ANALYTICS_SECTIONS.filter((s) => s.group === analyticsSubnavActive)) {
    const groups = section.compute(ctx);
    const block = document.createElement('div');
    block.className = 'analytics-block';

    if (section.chart === 'map') block.classList.add('analytics-block-wide');

    const h3 = document.createElement('h3');
    h3.textContent = i18n.t(section.titleKey);
    block.appendChild(h3);

    const totalEntries = groups.flatMap((g) => g.entries);
    const summary = document.createElement('p');
    summary.className = 'analytics-summary';
    summary.textContent = i18n.t('analyticsSummaryLine', {
      count: i18n.number(totalEntries.length),
      unique: i18n.number(uniqueUrlCount(totalEntries)),
      domains: i18n.number(distinctDomainCount(totalEntries)),
    });
    block.appendChild(summary);

    if (section.noteKey) {
      const note = document.createElement('p');
      note.className = 'analytics-summary analytics-disclosure';
      note.textContent = i18n.t(section.noteKey);
      block.appendChild(note);
    }

    const onSelect = (g) => enterAnalyticsGroup(section.type, g);
    const labelFor = section.labelFor ? (g) => section.labelFor(g, totalEntries.length) : analyticsGroupLabel;

    if (section.chart === 'map') {
      // Matomo-style split: map ~65% of the width, country list alongside
      // it (not stacked below) -- mirrors dashboard.js's identical change;
      // renderWorldMap()/renderBarChart() themselves are untouched.
      const split = document.createElement('div');
      split.className = 'geo-split';

      const mapContainer = document.createElement('div');
      mapContainer.className = 'worldmap-container';
      renderWorldMap(mapContainer, { geoJsonUrl: '/src/data/ne_50m_admin0_countries.geojson', groups, onSelect, noDataLabel: i18n.t('analyticsNoData') });
      split.appendChild(mapContainer);

      const listContainer = document.createElement('div');
      listContainer.className = 'analytics-chart';
      const listGroups = section.listCompute ? section.listCompute(groups) : groups;
      const listRendered = renderBarChart(listContainer, { groups: listGroups, labelFor, onSelect });
      if (!listRendered) {
        const empty = document.createElement('p');
        empty.textContent = i18n.t('analyticsNoData');
        listContainer.appendChild(empty);
      }
      split.appendChild(listContainer);
      block.appendChild(split);
    } else {
      const chartContainer = document.createElement('div');
      chartContainer.className = 'analytics-chart';
      const renderFn = section.chart === 'donut' ? renderDonutChart : renderBarChart;
      const rendered = renderFn(chartContainer, { groups, labelFor, onSelect });
      if (!rendered) {
        const empty = document.createElement('p');
        empty.textContent = i18n.t('analyticsNoData');
        chartContainer.appendChild(empty);
      }
      block.appendChild(chartContainer);
    }
    container.appendChild(block);
  }
}

// Portable has no tab system (a single scrolling page of workflow-step
// cards) -- "switch to Results"/"return to Analytics" means scroll the
// relevant card into view, not activate a tab.
function enterAnalyticsGroup(type, group) {
  selectedFolder = null;
  recomputeSelectedBranchFolderIds();
  closeRenameFolderRow();
  updateFolderActionButtons();
  activeGroup = { type: `analytics:${type}`, key: group.key, label: analyticsGroupLabel(group), ids: new Set(group.entries.map((e) => e.id)), source: 'analytics' };
  groupListView = null;
  renderFolderTree();
  renderGroupHeader();
  renderGroupListPanel();
  renderResultsTable();
  const step = el('step-scan');
  if (step) step.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function returnToAnalytics() {
  selectedFolder = null;
  recomputeSelectedBranchFolderIds();
  closeRenameFolderRow();
  updateFolderActionButtons();
  activeGroup = null;
  groupListView = null;
  renderFolderTree();
  renderGroupHeader();
  renderGroupListPanel();
  renderResultsTable();
  renderAnalytics();
  const step = el('step-analytics');
  if (step) step.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* ---------------- Stage 4: website activity category (manual + auto) ---------------- */

async function saveCategoryAssignment(id, category) {
  const record = { id, category, assignedAt: Date.now() };
  await storage.categoryAssignments.put(record);
  categoryAssignmentsById[id] = record;
  renderAnalytics();
}

// Mirrors dashboard.js's buildCategoryCell() -- same per-row <select> of
// known categories + "Other..." swap-to-text-input pattern, adapted to
// this file's own renderResultsTable()/el() conventions.
function buildCategoryCell(entry) {
  const td = document.createElement('td');
  if (categoryCustomEditingId === entry.id) {
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'category-custom-input';
    input.placeholder = i18n.t('categoryCustomPlaceholder');
    const saveBtn = document.createElement('button');
    saveBtn.textContent = i18n.t('save');
    saveBtn.addEventListener('click', async () => {
      const value = input.value.trim();
      if (!value) return;
      await saveCategoryAssignment(entry.id, value);
      categoryCustomEditingId = null;
      renderResultsTable();
    });
    const cancelBtn = document.createElement('button');
    cancelBtn.textContent = i18n.t('cancel');
    cancelBtn.addEventListener('click', () => {
      categoryCustomEditingId = null;
      renderResultsTable();
    });
    td.appendChild(input);
    td.appendChild(saveBtn);
    td.appendChild(cancelBtn);
    return td;
  }

  const currentCategory = effectiveCategory(entry, categoryAssignmentsById);
  const select = document.createElement('select');
  for (const value of allCategoryOptions(categoryAssignmentsById)) {
    const opt = document.createElement('option');
    opt.value = value;
    opt.textContent = categoryLabel(value);
    if (value === currentCategory) opt.selected = true;
    select.appendChild(opt);
  }
  const otherOpt = document.createElement('option');
  otherOpt.value = '__other__';
  otherOpt.textContent = i18n.t('categoryOther');
  select.appendChild(otherOpt);
  select.addEventListener('change', () => {
    if (select.value === '__other__') {
      categoryCustomEditingId = entry.id;
      renderResultsTable();
      return;
    }
    saveCategoryAssignment(entry.id, select.value);
  });
  td.appendChild(select);
  return td;
}

// Renaming a folder changes only workingTree (and anything exported from
// it afterward) -- originalImportedTree is never touched, so "Export
// Original (All)" always reflects the untouched import, exactly like the
// existing bookmark-edit feature's identity guarantees. Never mutates an
// existing entry object in place: workingTree can still share object
// references with originalImportedTree (a shallow copy at import time),
// so every entry that changes gets a new object instead, same pattern
// saveEdit()/deleteSelected() already use for the same reason.
function renameSelectedFolder(newTitle) {
  const title = newTitle.trim();
  if (!selectedFolder || !title) return;
  const idx = workingTree.findIndex((e) => e.isFolder && e.id === selectedFolder.id);
  if (idx === -1) return; // selection no longer exists in the working collection
  const renamedTree = workingTree.map((e) => (e.id === selectedFolder.id ? { ...e, title } : e));
  workingTree = foldertree.recomputePaths(renamedTree);
  bookmarkEntries = workingTree.filter((e) => !e.isFolder && e.url);
  // Rebuilds the tree WITHOUT resetting collapse state (unlike
  // rebuildFolderTree(), which deliberately collapses everything on a
  // real tree change) -- a rename changes one node's title, not the
  // user's navigation state.
  folderNodes = foldertree.buildFolderTree(workingTree);
  selectedFolder = { ...selectedFolder, title };
  recomputeSelectedBranchFolderIds();
  closeRenameFolderRow();
  renderFolderTree();
  renderResultsTable();
}

// Exports exactly the selected folder's own branch -- itself, every
// nested folder (including empty ones), and every bookmark in any of
// them -- as standard Netscape bookmark HTML. collectBranch walks
// id/parentId links, so a folder elsewhere that happens to share a title
// (or a whole path of titles) is never pulled in. Reads workingTree, so a
// rename made via renameSelectedFolder() above is reflected.
function exportSelectedFolderBranch() {
  if (!selectedFolder) return;
  const branch = foldertree.collectBranch(workingTree, selectedFolder.id);
  downloadFile('bookmarks-folder.html', importexport.generateNetscapeHtml(branch), 'text/html');
}

// --- Selection + delete/undo workflow state, all in-memory only, never
// persisted via storage.js, reset on every fresh import.
//   - selectedIds: THE one selection mechanism, a flat Set<entry.id>. A
//     bookmark is selected iff its id is in this set -- no separate
//     "exclusion"/"approval" concept layered on top, and no precedence
//     bookkeeping: whichever control last touched an id (a per-row click,
//     the header "select all visible", a bulk dead-link/duplicate
//     checkbox, or the duplicate-group picker's Apply) wins, exactly like
//     a conventional multi-select checkbox list. Selecting never mutates
//     anything by itself; only the action bar's Delete Selected does, and
//     only after explicit confirmation.
//   - lastDeletion: the most recent Delete Selected's removed entries
//     (ascending original index in `workingTree`), or null. Single-level
//     undo, not a full stack -- cleared by a successful Undo or replaced
//     by the next deletion.
let selectedIds = new Set();
let lastDeletion = null;
let lastDeletionGroupIds = null; // ids the most recent deletion removed from activeGroup.ids, if any -- restored by undoDeletion()

// Used by the header "select all visible" checkbox: checked iff every
// candidate is currently selected, indeterminate iff some (but not all)
// are. (Previously also shared by the "select confirmed dead"/"select
// duplicates" bulk checkboxes -- removed; clicking the Confirmed Dead/
// Extra Copies stat now opens that exact collection, then "Select Entire
// Group" in the icon toolbar selects it -- one mechanism, not two.)
function updateStampCheckboxState(id, candidateIds) {
  const box = el(id);
  if (candidateIds.length === 0) {
    box.checked = false;
    box.indeterminate = false;
    return;
  }
  const selectedCount = candidateIds.filter((cid) => selectedIds.has(cid)).length;
  box.checked = selectedCount === candidateIds.length;
  box.indeterminate = selectedCount > 0 && selectedCount < candidateIds.length;
}

function renderActionBar() {
  updateScanButton();
  const n = selectedIds.size;
  el('selectedCount').textContent = i18n.t('selected', { n: i18n.number(n) });
  el('btnExportSelectedHtml').disabled = n === 0;
  el('btnExportSelectedJson').disabled = n === 0;
  el('btnDeleteSelected').disabled = n === 0;
  el('btnClearSelection').disabled = n === 0;
  el('btnUndoDelete').hidden = !lastDeletion;
}

function renderCollectionStatus() {
  const container = el('collectionStatus');
  container.textContent = '';
  const summary = document.createElement('dl');
  summary.className = 'review-summary';
  const deletedCount = originalImportedTree.filter((e) => !e.isFolder && e.url).length - bookmarkEntries.length;
  for (const [label, value] of [
    [i18n.t('originalBookmarks'), originalImportedTree.filter((e) => !e.isFolder && e.url).length],
    [i18n.t('workingCollection'), bookmarkEntries.length],
    [i18n.t('deletedSession'), deletedCount],
  ]) {
    const dt = document.createElement('dt');
    dt.textContent = label;
    const dd = document.createElement('dd');
    dd.textContent = i18n.number(value);
    summary.appendChild(dt);
    summary.appendChild(dd);
  }
  container.appendChild(summary);
}

function applyMode() {
  document.body.dataset.mode = uiMode;
  document.querySelectorAll('#modeToggle button[data-mode]').forEach((b) => {
    b.classList.toggle('active', b.dataset.mode === uiMode);
  });
  renderResultsTable();
  renderDuplicates();
  renderCollectionStatus();
  renderActionBar();
}

el('modeToggle').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-mode]');
  if (!btn || btn.dataset.mode === uiMode) return;
  uiMode = btn.dataset.mode;
  applyMode();
});

el('themeToggle').addEventListener('click', async () => {
  const current = document.documentElement.dataset.theme
    || (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  const next = current === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  el('themeIcon').setAttribute('href', next === 'dark' ? '#i-moon' : '#i-sun');
  await storage.setSetting('theme', next);
});

// Analytics as a completely separate workspace: exactly one of
// #view-bookmarks/#view-analytics is ever visible, toggled here -- never
// both, in either Simple or Advanced Mode. Mirrors the browser extension's
// tab model (dashboard.js's activateTab()).
el('primaryNav').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-view]');
  if (!btn) return;
  document.querySelectorAll('#primaryNav button').forEach((b) => b.classList.toggle('active', b === btn));
  document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${btn.dataset.view}`));
});

// Contextual "i" help popovers -- replaces several permanent explanatory
// paragraphs with the same text shown on demand instead (mirrors the
// extension's identical pattern).
document.querySelectorAll('.info-btn').forEach((btn) => {
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const pop = el(`pop-${btn.dataset.info}`);
    const open = !pop.hidden;
    document.querySelectorAll('.info-pop').forEach((p) => { p.hidden = true; });
    pop.hidden = open;
  });
});
document.addEventListener('click', () => {
  document.querySelectorAll('.info-pop').forEach((p) => { p.hidden = true; });
});

el('languageSelect').addEventListener('change', (e) => {
  applyLanguage(e.target.value);
});

function recomputeDuplicates() {
  duplicateGroups = findDuplicates(bookmarkEntries);
  duplicateCountByUrl = new Map();
  for (const g of duplicateGroups) duplicateCountByUrl.set(g.url, g.entries.length);
}

// Per-group keep-picker, ported from the browser extension's Duplicates tab
// (dashboard.js) — same radio-per-entry pattern, same shared duplicateGroups
// shape from src/duplicates.js. The extension's version removes the
// non-kept copies from the live chrome.bookmarks tree directly; there is no
// live store here, so "Apply" only ever adjusts `selectedIds` (the same set
// every other selection control uses), never mutates bookmarkEntries or
// workingTree itself -- selecting is not deleting.
function renderDuplicates() {
  const container = el('duplicatesList');
  if (!container) return;
  container.textContent = '';
  duplicateGroups.forEach((group, groupIndex) => {
    const div = document.createElement('div');
    div.className = 'group';
    const h3 = document.createElement('h3');
    h3.textContent = group.url;
    div.appendChild(h3);

    const ul = document.createElement('ul');
    const radioName = `dupgroup-${groupIndex}`;
    const currentlySelected = new Set(group.entries.filter((e) => selectedIds.has(e.id)).map((e) => e.id));

    const liAll = document.createElement('li');
    const radioAll = document.createElement('input');
    radioAll.type = 'radio';
    radioAll.name = radioName;
    radioAll.value = '__keep_all__';
    radioAll.checked = currentlySelected.size === 0;
    liAll.appendChild(radioAll);
    liAll.appendChild(document.createTextNode(` ${i18n.t('keepAll')}`));
    ul.appendChild(liAll);

    for (const entry of group.entries) {
      const li = document.createElement('li');
      const radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = radioName;
      radio.value = entry.id;
      // Reflects a prior Apply for this exact group: checked iff this is
      // the one entry NOT currently selected while its siblings are.
      radio.checked = currentlySelected.size === group.entries.length - 1 && !currentlySelected.has(entry.id);
      li.appendChild(radio);
      const label = document.createElement('span');
      const pathStr = entry.path && entry.path.length ? entry.path.join(' / ') + ' / ' : '';
      label.textContent = ` ${i18n.t('keep', { item: `${pathStr}${entry.title}` })}`;
      li.appendChild(label);
      ul.appendChild(li);
    }
    div.appendChild(ul);

    const btn = document.createElement('button');
    btn.textContent = i18n.t('apply');
    btn.addEventListener('click', () => {
      const checked = ul.querySelector('input[type="radio"]:checked');
      if (!checked) {
        el('progress').textContent = i18n.t('pickOption');
        return;
      }
      // Always deselect this group first before reapplying -- this is the
      // undo path for "I changed my mind, keep all copies".
      for (const e of group.entries) selectedIds.delete(e.id);
      if (checked.value !== '__keep_all__') {
        const keepId = checked.value;
        for (const e of group.entries) {
          if (e.id !== keepId) selectedIds.add(e.id);
        }
      }
      renderCollectionStatus();
      renderActionBar();
      renderResultsTable();
    });
    div.appendChild(btn);

    container.appendChild(div);
  });
}

async function handleImportFile(file) {
  const text = await file.text();
  let items;
  try {
    items = file.name.toLowerCase().endsWith('.json') ? importexport.parseJsonBackup(text) : importexport.parseNetscapeHtml(text);
  } catch (err) {
    el('importSummary').textContent = i18n.t('parseError', { error: err.message });
    return;
  }
  // ids now come straight from the parser (stable for this session, unique
  // across both folders and bookmarks) -- no more local re-numbering, which
  // used to throw away every folder entry and left export with no way to
  // reconstruct the original structure (see CHANGELOG for the defect this
  // replaces).
  // originalImportedTree is never touched again after this point -- it is
  // what "Export Original (All)" always reads, regardless of any deletion
  // made to workingTree later in the session. workingTree starts as a
  // shallow copy (same entry objects, independent array) so splicing one
  // never affects the other.
  originalImportedTree = items;
  workingTree = items.slice();
  bookmarkEntries = workingTree.filter((it) => !it.isFolder && it.url);
  // A failure here (most likely: this tab's local backend process is no
  // longer running -- see the heartbeat watchdog in main.go) must still be
  // visible to the user instead of leaving the page looking like nothing
  // happened at all.
  try {
    resultsByUrl = await storage.getResultsByUrl();
    manualVerificationByUrl = await storage.getManualVerificationByUrl();
    categoryAssignmentsById = await storage.getCategoryAssignmentsById();
  } catch (err) {
    el('importSummary').textContent = i18n.t('backendUnreachable', { error: err.message });
    return;
  }
  // A fresh import means a fresh set of entries/ids — stale in-memory
  // selection/undo/group state from a previous file would be meaningless
  // here (same reasoning as resetting collapse state on a real tree
  // rebuild elsewhere in this file).
  selectedIds = new Set();
  lastDeletion = null;
  lastDeletionGroupIds = null;
  activeGroup = null;
  groupListView = null;
  recomputeDuplicates();
  rebuildFolderTree();
  closeRenameFolderRow();
  updateFolderActionButtons();
  el('importSummary').textContent = i18n.t('imported', { n: i18n.number(bookmarkEntries.length) });
  el('step-scan').hidden = false;
  el('step-clean').hidden = false;
  el('step-analytics').hidden = false;
  el('step-export').hidden = false;
  renderCounters();
  renderAnalyticsSubnav();
  renderAnalytics();
  renderFolderTree();
  renderGroupHeader();
  renderGroupListPanel();
  renderResultsTable();
  renderDuplicates();
  renderCollectionStatus();
  renderActionBar();
}

// Every displayed statistic is clickable (when non-zero) and opens exactly
// the collection it counts, via the same enterUrlGroup()/openGroupListView()
// mechanism every other group entry point already uses -- never touches
// selectedIds, so opening a group never selects or modifies anything by
// itself (selection stays a deliberate, separate action: "Select Entire
// Group" in the icon toolbar below).
function renderCounters() {
  const working = bookmarkEntries.filter((e) => resultsByUrl[e.url] && resultsByUrl[e.url].classification === 'working');
  const dead = bookmarkEntries.filter((e) => linktest.isConfirmedBroken(resultsByUrl[e.url]));
  // Shown separately from working/dead so a safety-skipped bookmark (private
  // address, embedded credentials, a recognizable sensitive-link pattern, or
  // an unsupported scheme) is never confused with an untested or a broken
  // one -- see simplelabels.js for the reason shown per-row.
  const skipped = bookmarkEntries.filter((e) => resultsByUrl[e.url] && resultsByUrl[e.url].classification === 'skipped');
  const extraCopies = [];
  for (const g of duplicateGroups) {
    const [, ...rest] = g.entries;
    extraCopies.push(...rest);
  }
  const container = el('counters');
  container.textContent = '';
  for (const [label, value, onClick] of [
    [i18n.t('bookmarks'), bookmarkEntries.length, showAllBookmarks],
    [i18n.t('working'), working.length, working.length ? () => enterUrlGroup('status', 'working', i18n.t('working'), working) : null],
    [i18n.t('deadLinks'), dead.length, dead.length ? () => enterUrlGroup('status', 'dead', i18n.t('deadLinks'), dead) : null],
    [i18n.t('skipped'), skipped.length, skipped.length ? () => enterUrlGroup('status', 'skipped', i18n.t('skipped'), skipped) : null],
    [i18n.t('uniqueUrls'), uniqueUrlGroups(bookmarkEntries).length, () => openGroupListView('uniqueUrls')],
    [i18n.t('dupGroups'), duplicateGroups.length, () => openGroupListView('duplicates')],
    [i18n.t('extraCopies'), extraCopies.length, extraCopies.length ? () => enterUrlGroup('status', 'extraCopies', i18n.t('extraCopies'), extraCopies) : null],
  ]) {
    const stat = document.createElement(onClick ? 'button' : 'div');
    stat.className = onClick ? 'stat stat-link' : 'stat';
    if (onClick) {
      stat.type = 'button';
      stat.addEventListener('click', onClick);
    }
    const l = document.createElement('div');
    l.className = 'stat-label';
    l.textContent = label;
    const v = document.createElement('div');
    v.className = 'stat-value';
    v.textContent = i18n.number(value);
    stat.appendChild(l);
    stat.appendChild(v);
    container.appendChild(stat);
  }
}

/* ---------------- Context-aware single Scan button ----------------
   One button, one label, one scope -- computed fresh on every call, never
   silently narrowed by search text or status filters. Precedence: an
   explicit individual selection always wins; otherwise a selected folder
   (itself represented as activeGroup.type === 'folder', see selectFolder());
   otherwise any other active group (a clicked stat, duplicate group, etc.);
   otherwise everything. */
function scanScopeInfo() {
  if (selectedIds.size > 0) {
    return { kind: 'selected', entries: bookmarkEntries.filter((e) => selectedIds.has(e.id)) };
  }
  if (activeGroup && activeGroup.type === 'folder') {
    return { kind: 'folder', entries: bookmarkEntries.filter(matchesFolder), name: activeGroup.label };
  }
  if (activeGroup) {
    return { kind: 'group', entries: bookmarkEntries.filter((e) => activeGroup.ids.has(e.id)), name: activeGroup.label };
  }
  return { kind: 'all', entries: bookmarkEntries };
}

const SCAN_LABEL_KEYS = { all: 'scanAllLabel', folder: 'scanFolderLabel', selected: 'scanSelectedLabel', group: 'scanGroupLabel' };
const SCAN_TOOLTIP_KEYS = { all: 'scanScopeTooltipAll', folder: 'scanScopeTooltipFolder', selected: 'scanScopeTooltipSelected', group: 'scanScopeTooltipGroup' };

function updateScanButton() {
  const btn = el('btnScan');
  if (!btn) return;
  const scope = scanScopeInfo();
  const n = scope.entries.length;
  btn.querySelector('span').textContent = i18n.t(SCAN_LABEL_KEYS[scope.kind]);
  btn.title = i18n.t(SCAN_TOOLTIP_KEYS[scope.kind], { n: i18n.number(n), name: scope.name });
}

// Filtering (active group + free-text search) is now the ONLY thing that
// narrows this list -- the old Simple-mode "dead only"/"duplicates only"
// checkboxes are gone, replaced entirely by the clickable stats above
// (click "Confirmed Dead"/"Extra Copies" to open that exact collection via
// the same activeGroup mechanism every other group uses).
function getFilteredEntries() {
  let entries = bookmarkEntries.filter(matchesActiveGroup);
  if (searchQuery) {
    const q = searchQuery.toLowerCase();
    entries = entries.filter((e) =>
      e.title.toLowerCase().includes(q) ||
      e.url.toLowerCase().includes(q) ||
      (e.path && e.path.length && e.path.join(' / ').toLowerCase().includes(q))
    );
  }
  return entries;
}

// Renders a bookmark's URL as a real clickable link (http/https only --
// see linktest.isSafeClickableUrl) so normal browser behaviour (open in
// new tab, right-click "copy link", middle-click, etc.) all work
// natively. Nothing here intercepts the click or suppresses any default
// browser action.
function appendUrlCell(td, url) {
  if (linktest.isSafeClickableUrl(url)) {
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.textContent = url;
    a.title = url;
    td.appendChild(a);
  } else {
    td.textContent = url;
    td.title = url;
  }
}

function renderResultsTable() {
  const tbody = el('resultsBody');
  tbody.textContent = '';
  // Column sort is a display-only reorder of the already-filtered entries
  // -- getFilteredEntries() itself is untouched, so every other consumer
  // (exports, which read workingTree/originalImportedTree directly and
  // never call this function; select-all-visible, which only needs the id
  // set) keeps its existing order and behaviour regardless of
  // whether a sortable header has been clicked.
  const visibleEntries = getFilteredEntries();
  if (sortColumn) {
    const collator = i18n.collator();
    const numeric = NUMERIC_SORT_COLUMNS.has(sortColumn);
    visibleEntries.sort((a, b) => {
      const ka = sortKeyFor(sortColumn, a);
      const kb = sortKeyFor(sortColumn, b);
      const cmp = numeric ? ka - kb : collator.compare(ka, kb);
      return sortDirection === 'asc' ? cmp : -cmp;
    });
  }
  // Header "select/deselect all visible" reflects only the currently-
  // filtered rows -- never touches a hidden row's selection.
  updateStampCheckboxState('selectAllVisible', visibleEntries.map((e) => e.id));
  for (const entry of visibleEntries) {
    const result = resultsByUrl[entry.url] || null;
    const dupCount = duplicateCountByUrl.get(entry.url) || 1;
    const tr = document.createElement('tr');
    tr.className = [
      selectedIds.has(entry.id) ? 'row-selected' : '',
      linktest.isConfirmedBroken(result) ? 'row-dead' : '',
    ].filter(Boolean).join(' ');

    // First column, both modes: the single selection checkbox -- a
    // conventional, neutral "is this row selected" toggle. Selecting never
    // mutates or exports anything by itself; the action bar's buttons do.
    const tdSelect = document.createElement('td');
    tdSelect.className = 'col-select';
    const selectCheckbox = document.createElement('input');
    selectCheckbox.type = 'checkbox';
    selectCheckbox.checked = selectedIds.has(entry.id);
    selectCheckbox.title = i18n.t('selectBookmark');
    selectCheckbox.addEventListener('change', () => {
      if (selectCheckbox.checked) selectedIds.add(entry.id);
      else selectedIds.delete(entry.id);
      renderActionBar();
      renderResultsTable();
    });
    tdSelect.appendChild(selectCheckbox);
    tr.appendChild(tdSelect);

    const isEditing = editingEntryId === entry.id;

    const tdTitle = document.createElement('td');
    tdTitle.className = 'title';
    let titleInput = null;
    if (isEditing) {
      titleInput = document.createElement('input');
      titleInput.type = 'text';
      titleInput.className = 'edit-title-input';
      titleInput.value = entry.title;
      tdTitle.appendChild(titleInput);
    } else {
      tdTitle.textContent = entry.title;
      tdTitle.title = entry.title;
    }
    tr.appendChild(tdTitle);

    const tdFolder = document.createElement('td');
    tdFolder.textContent = entry.path && entry.path.length ? entry.path.join(' / ') : i18n.t('root');
    tr.appendChild(tdFolder);

    const tdUrl = document.createElement('td');
    tdUrl.className = 'url';
    let urlInput = null;
    if (isEditing) {
      urlInput = document.createElement('input');
      urlInput.type = 'text';
      urlInput.className = 'edit-url-input';
      urlInput.value = entry.url;
      tdUrl.appendChild(urlInput);
    } else {
      appendUrlCell(tdUrl, entry.url);
    }
    tr.appendChild(tdUrl);

    const tdStatus = document.createElement('td');
    tdStatus.className = `cell-status status-${result ? result.classification : 'untested'}`;
    if (uiMode === 'simple') {
      const s = simpleStatus(result);
      const main = document.createElement('div');
      main.textContent = s.label;
      tdStatus.appendChild(main);
      if (s.explain) {
        const sub = document.createElement('div');
        sub.className = 'explain';
        sub.textContent = s.explain;
        tdStatus.appendChild(sub);
      }
    } else {
      const main = document.createElement('div');
      main.textContent = statusLabel(result ? result.classification : 'untested');
      tdStatus.appendChild(main);
      if (result && result.errorMessage) {
        const diag = document.createElement('div');
        diag.className = 'explain';
        diag.textContent = result.timedOut ? i18n.t('timeout', { error: result.errorMessage }) : result.errorMessage;
        tdStatus.appendChild(diag);
      } else if (result && result.classification === 'skipped') {
        // Previously bare "skipped" with no reason in Advanced mode -- a
        // skipped result has skipReason/skipDetail, not errorMessage.
        // Reuses simpleStatus()'s explain text, same wording Simple mode
        // already shows, rather than re-deciding the mapping again.
        const explain = simpleStatus(result).explain;
        if (explain) {
          const diag = document.createElement('div');
          diag.className = 'explain';
          diag.textContent = explain;
          tdStatus.appendChild(diag);
        }
      }
    }
    tr.appendChild(tdStatus);

    const tdHttp = document.createElement('td');
    tdHttp.className = 'advanced-only';
    tdHttp.textContent = result && result.httpStatus != null ? String(result.httpStatus) : '';
    tr.appendChild(tdHttp);

    const tdMethod = document.createElement('td');
    tdMethod.className = 'advanced-only';
    tdMethod.textContent = result ? result.method : '';
    tr.appendChild(tdMethod);

    const tdTime = document.createElement('td');
    tdTime.className = 'advanced-only';
    tdTime.textContent = result && result.responseTimeMs != null ? String(result.responseTimeMs) : '';
    tr.appendChild(tdTime);

    const tdDup = document.createElement('td');
    tdDup.textContent = dupCount > 1 ? `×${dupCount}` : '';
    tr.appendChild(tdDup);

    const tdManual = document.createElement('td');
    const manualRecord = manualVerificationByUrl[entry.url] || null;
    const manualSelect = document.createElement('select');
    for (const value of ['unverified', 'ok', 'broken']) {
      const opt = document.createElement('option');
      opt.value = value;
      opt.textContent = manualLabel(value);
      if ((manualRecord ? manualRecord.state : 'unverified') === value) opt.selected = true;
      manualSelect.appendChild(opt);
    }
    manualSelect.addEventListener('change', async () => {
      const record = { url: entry.url, state: manualSelect.value, verifiedAt: Date.now() };
      await storage.manualVerification.put(record);
      manualVerificationByUrl[entry.url] = record;
    });
    tdManual.appendChild(manualSelect);
    tr.appendChild(tdManual);

    tr.appendChild(buildCategoryCell(entry));

    const tdRetest = document.createElement('td');
    const retestBtn = document.createElement('button');
    retestBtn.textContent = i18n.t('retest');
    retestBtn.addEventListener('click', () => runScan([entry], { forceRetest: true }));
    tdRetest.appendChild(retestBtn);
    tr.appendChild(tdRetest);

    const tdEdit = document.createElement('td');
    if (isEditing) {
      const saveBtn = document.createElement('button');
      saveBtn.textContent = i18n.t('save');
      saveBtn.addEventListener('click', () => saveEdit(entry, titleInput.value, urlInput.value));
      const cancelBtn = document.createElement('button');
      cancelBtn.textContent = i18n.t('cancel');
      cancelBtn.addEventListener('click', () => {
        editingEntryId = null;
        renderResultsTable();
        maybeApplyPendingLanguage();
      });
      tdEdit.appendChild(saveBtn);
      tdEdit.appendChild(cancelBtn);
    } else {
      const editBtn = document.createElement('button');
      editBtn.textContent = i18n.t('edit');
      editBtn.addEventListener('click', () => {
        editingEntryId = entry.id;
        renderResultsTable();
      });
      tdEdit.appendChild(editBtn);
    }
    tr.appendChild(tdEdit);

    tbody.appendChild(tr);
  }
}

// Title and/or URL. Does NOT mutate `entry` in place: workingTree starts
// as `originalImportedTree.slice()` -- a shallow copy, so its entries are
// the SAME objects as originalImportedTree's. Mutating one in place would
// silently corrupt "Export Original (All)", which must only ever reflect
// the untouched import. Instead, replaces workingTree's array slot with a
// new object (same pattern deleteSelected/undoDeletion already use for
// the same reason) and re-derives bookmarkEntries, leaving
// originalImportedTree's own object fully untouched.
// Preserves identity (id) and folder location (parentId/path, both
// carried over unchanged). If the URL changed, resultsByUrl is keyed by
// URL, so the entry simply has no result under its new URL and renders
// as "Untested" -- no explicit reset needed, and nothing here auto-starts
// a retest. Saved exactly as typed, no normalization.
function saveEdit(entry, newTitle, newUrl) {
  const title = newTitle.trim();
  const url = newUrl.trim();
  if (!url) {
    el('progress').textContent = i18n.t('emptyUrl');
    return;
  }
  const idx = workingTree.findIndex((e) => e.id === entry.id);
  if (idx === -1) return; // already removed (e.g. Delete Selected) while the edit form was open
  workingTree[idx] = { ...workingTree[idx], title, url };
  bookmarkEntries = workingTree.filter((e) => !e.isFolder && e.url);
  editingEntryId = null;
  recomputeDuplicates();
  renderCounters();
  renderAnalytics();
  renderResultsTable();
  renderDuplicates();
  renderCollectionStatus();
  maybeApplyPendingLanguage();
}

// Disables every bulk scan-starting control while a scan is active, so a
// second click can't even reach the scanActive guard above -- previously
// the guard caught it (no double-run ever actually happened) but the click
// still produced an interruptive inline message. Per-row Retest buttons are
// intentionally left alone: a full table re-render per button would be
// needed to disable all of them too, and the existing guard already
// prevents any real conflict.
function setScanButtonsDisabled(disabled) {
  el('btnScan').disabled = disabled;
  el('btnRetestFailed').disabled = disabled;
  el('btnScanUntested').disabled = disabled;
  // Stage 2 group operations -- gated against a running scan from the
  // start, per the spec's "prevent conflicting operations during active
  // scans" (mirrors dashboard.js's setScanButtonsDisabled()).
  el('btnSelectGroup').disabled = disabled;
  el('btnCopyUrls').disabled = disabled;
  el('btnCopyTitlesUrls').disabled = disabled;
  el('btnBackupSelected').disabled = disabled;
}

async function runScan(entries = bookmarkEntries, { forceRetest = false } = {}) {
  if (scanActive) {
    el('progress').textContent = i18n.t('scanRunning');
    return;
  }
  const uniqueMap = new Map();
  for (const e of entries) if (e.url && !uniqueMap.has(e.url)) uniqueMap.set(e.url, e);
  let toTest = [...uniqueMap.keys()];
  if (!forceRetest) toTest = toTest.filter((u) => !resultsByUrl[u]);
  if (toTest.length === 0) {
    el('progress').textContent = forceRetest ? i18n.t('nothingRetest') : i18n.t('nothingTest');
    return;
  }
  const total = toTest.length;
  scanActive = true;
  scanStopRequested = false;
  setScanButtonsDisabled(true);

  scanProgress = createScanProgress(total);
  scanActivityUrl = null;
  updateScanBar({ progress: scanProgress, status: 'scanning', activityUrl: null });
  clearInterval(scanTickInterval);
  // onResult alone goes quiet for the full per-request timeout if a request
  // hangs (nothing fires in between) -- this keeps the elapsed-time text
  // ticking regardless, so the bar never looks frozen/stuck mid-scan.
  scanTickInterval = setInterval(() => {
    updateScanBar({ progress: scanProgress, status: 'scanning', activityUrl: scanActivityUrl });
  }, 250);
  // Measured, not assumed: a full renderResultsTable() rebuilds every row
  // in the DOM (3,200 rows in real-world testing), and the ORIGINAL code
  // called it on every single completed result. Against a 2,200-URL
  // synthetic scan where each individual request resolved in under 4ms,
  // this throttling-free version took 307s to reach only 1,930/2,200
  // (~6.4 results/sec) -- the network was never the bottleneck, the
  // per-result full-table redraw was. The scan bar's own text update
  // (src/scanbar.js) still runs every single result, so the live counter
  // stays accurate and responsive; the expensive full redraws are capped
  // to roughly 5/sec during the scan, with one final unconditional redraw
  // after the loop so the end state is never stale no matter when the
  // last throttled render happened to land.
  let lastRenderAt = 0;
  const RENDER_THROTTLE_MS = 200;
  try {
    await linktest.runLinkTests(
      toTest.map((url) => ({ url })),
      {
        onStart: (entry) => {
          scanActivityUrl = entry.url;
        },
        onResult: (entry, result) => {
          resultsByUrl[entry.url] = result;
          storage.results.put(result);
          recordScanResult(scanProgress, result);
          updateScanBar({ progress: scanProgress, status: 'scanning', activityUrl: scanActivityUrl });
          const now = performance.now();
          if (now - lastRenderAt >= RENDER_THROTTLE_MS) {
            lastRenderAt = now;
            renderResultsTable();
            renderCounters();
            renderAnalytics();
            renderCollectionStatus();
          }
        },
        // Each already-completed result was persisted via storage.results.put
        // above as it arrived, not batched at the end — so stopping mid-scan
        // and re-running later only re-tests whatever didn't finish yet,
        // same interrupted-scan-recovery guarantee the browser extension has.
        shouldStop: () => scanStopRequested,
      }
    );
  } finally {
    // Read before resetting below, so the stopped-vs-completed distinction
    // in the bar's status text reflects what actually happened this run.
    const wasStopped = scanStopRequested;
    renderResultsTable();
    renderCounters();
    renderAnalytics();
    renderCollectionStatus();
    scanActive = false;
    scanStopRequested = false;
    setScanButtonsDisabled(false);
    clearInterval(scanTickInterval);
    scanTickInterval = null;
    updateScanBar({ progress: scanProgress, status: wasStopped ? 'stopped' : 'completed', activityUrl: null });
    scanActivityUrl = null;
    maybeApplyPendingLanguage();
  }
}

function downloadFile(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Literal, unfiltered export of the COMPLETE ORIGINAL collection as it was
// at import time -- always reads originalImportedTree, never workingTree,
// so it is unaffected by any deletion made later in the session. Always a
// new, separate filename; the imported file itself is never overwritten.
function exportAllEntries(format) {
  if (format === 'html') {
    downloadFile('bookmarks-export.html', importexport.generateNetscapeHtml(originalImportedTree), 'text/html');
  } else {
    downloadFile('bookmarks-export.json', importexport.generateJsonBackup(originalImportedTree, resultsByUrl), 'application/json');
  }
}

// The current working collection -- originalImportedTree minus whatever
// Delete Selected has removed this session (and not since undone). No
// approval gate: the commitment moment is Delete Selected's own
// confirmation dialog, not a later tick-box before export.
function exportWorkingCollection(format) {
  if (format === 'html') {
    downloadFile('bookmarks-working.html', importexport.generateNetscapeHtml(workingTree), 'text/html');
  } else {
    downloadFile('bookmarks-working.json', importexport.generateJsonBackup(workingTree, resultsByUrl), 'application/json');
  }
}

// Exports exactly the currently-selected bookmarks, PLUS every ancestor
// folder needed to reconstruct their original hierarchy (a folder that
// isn't itself selected is never a bookmark, so it's always safe to include
// unconditionally alongside the selected entries) -- selecting a subset of
// bookmarks without their folders would otherwise silently flatten them to
// root on export (the same defect the folder-hierarchy correction fixed).
// `ids` defaults to the live selection; backupSelectedGroup() below passes
// its own selection-or-group-fallback set instead, without touching the
// real selectedIds state, reusing this exact hierarchy-walking logic.
function exportSelected(format, ids = selectedIds) {
  if (ids.size === 0) return;
  const byId = new Map(workingTree.map((e) => [e.id, e]));
  const neededFolderIds = new Set();
  for (const e of bookmarkEntries) {
    if (!ids.has(e.id)) continue;
    let pid = e.parentId;
    while (pid != null && !neededFolderIds.has(pid)) {
      neededFolderIds.add(pid);
      const parent = byId.get(pid);
      pid = parent ? parent.parentId : null;
    }
  }
  const entries = workingTree.filter((e) => (e.isFolder && neededFolderIds.has(e.id)) || ids.has(e.id));
  if (format === 'html') {
    downloadFile('bookmarks-selected.html', importexport.generateNetscapeHtml(entries), 'text/html');
  } else {
    downloadFile('bookmarks-selected.json', importexport.generateJsonBackup(entries, resultsByUrl), 'application/json');
  }
}

/* ---------------- Stage 2: shared group operations ---------------- */

async function copyUrls() {
  const entries = getSelectionOrGroupEntries();
  if (entries.length === 0) {
    el('progress').textContent = i18n.t('nothingToCopy');
    return;
  }
  try {
    await navigator.clipboard.writeText(formatUrlsList(entries));
    el('progress').textContent = i18n.t('copiedUrls', { n: i18n.number(entries.length) });
  } catch (err) {
    el('progress').textContent = i18n.t('copyError', { error: err.message });
  }
}

async function copyTitlesAndUrls() {
  const entries = getSelectionOrGroupEntries();
  if (entries.length === 0) {
    el('progress').textContent = i18n.t('nothingToCopy');
    return;
  }
  try {
    await navigator.clipboard.writeText(formatTitlesAndUrlsList(entries));
    el('progress').textContent = i18n.t('copiedTitlesUrls', { n: i18n.number(entries.length) });
  } catch (err) {
    el('progress').textContent = i18n.t('copyError', { error: err.message });
  }
}

// "Backup Selected (preserves folder hierarchy)" for the portable utility
// IS exportSelected('json') -- there is no live store here to back up into
// (no chrome.bookmarks, no persisted working-collection database), so a
// downloadable file that already walks up every needed ancestor folder
// (see exportSelected()'s own comment) is the hierarchy-preserving backup.
// Reuses that function entirely; this is only a second, group-aware,
// selection-or-fallback entry point into it.
function backupSelectedGroup() {
  const entries = getSelectionOrGroupEntries();
  if (entries.length === 0) {
    el('progress').textContent = i18n.t('nothingToBackup');
    return;
  }
  exportSelected('json', new Set(entries.map((e) => e.id)));
  el('progress').textContent = i18n.t('backedUpPortable', { n: i18n.number(entries.length) });
}

// Removes every selected bookmark from workingTree only -- never touches
// originalImportedTree, never calls any live-browser bookmarks API (this
// is the portable utility; there is no live browser profile here). Records
// each removed entry's exact prior index (ascending) so Undo can splice
// every one back to its original position, which also restores its
// original folder (parentId is part of the stored entry, untouched).
// Folders themselves are never selectable from the results table and are
// therefore never deleted by this action.
function deleteSelected() {
  if (selectedIds.size === 0) return;
  const count = selectedIds.size;
  const confirmed = window.confirm(i18n.t('deleteSelectedConfirm', { n: i18n.number(count) }));
  if (!confirmed) return;

  const removed = [];
  for (let i = 0; i < workingTree.length; i++) {
    const e = workingTree[i];
    if (!e.isFolder && selectedIds.has(e.id)) removed.push({ entry: e, index: i });
  }
  // Splice from the highest original index down to the lowest, so removing
  // a later item never shifts an earlier item's already-recorded index.
  for (let k = removed.length - 1; k >= 0; k--) {
    workingTree.splice(removed[k].index, 1);
  }
  lastDeletion = removed; // already ascending by original index -- see undoDeletion()
  // A 'url'/'duplicate' group's membership is a materialized id Set --
  // record exactly which of its ids this deletion removed, so Undo can put
  // back precisely those (and no others) without guessing.
  if (activeGroup && activeGroup.ids) {
    lastDeletionGroupIds = removed.map((r) => r.entry.id).filter((id) => activeGroup.ids.has(id));
    for (const id of lastDeletionGroupIds) activeGroup.ids.delete(id);
  } else {
    lastDeletionGroupIds = null;
  }
  selectedIds = new Set();
  bookmarkEntries = workingTree.filter((e) => !e.isFolder && e.url);
  recomputeDuplicates();
  renderCounters();
  renderAnalytics();
  renderResultsTable();
  renderDuplicates();
  renderCollectionStatus();
  renderActionBar();
  renderGroupHeader();
}

// Re-inserts the most recent deletion's entries at their recorded original
// indices, processed ascending -- each insertion only shifts indices AFTER
// it, so an earlier recorded index is never invalidated by inserting a
// later one first. Reproduces the exact original array, including each
// restored bookmark's original folder (parentId) and sibling position.
function undoDeletion() {
  if (!lastDeletion) return;
  for (const r of lastDeletion) {
    workingTree.splice(r.index, 0, r.entry);
  }
  lastDeletion = null;
  if (activeGroup && activeGroup.ids && lastDeletionGroupIds) {
    for (const id of lastDeletionGroupIds) activeGroup.ids.add(id);
  }
  lastDeletionGroupIds = null;
  bookmarkEntries = workingTree.filter((e) => !e.isFolder && e.url);
  recomputeDuplicates();
  renderCounters();
  renderAnalytics();
  renderResultsTable();
  renderDuplicates();
  renderCollectionStatus();
  renderActionBar();
  renderGroupHeader();
}

// --- Lifecycle: explicit Exit button + heartbeat (covers the user just
// closing the tab/browser without clicking Exit — never rely on tab-close
// alone). ---
el('btnExit').addEventListener('click', async () => {
  try { await apiCall('/api/exit', {}); } catch { /* backend may already be gone */ }
  el('btnExit').textContent = i18n.t('exited');
  el('btnExit').disabled = true;
});

setInterval(() => {
  apiCall('/api/heartbeat', {}).catch(() => { /* backend gone; nothing to do client-side */ });
}, 3000);

el('importFile').addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (file) handleImportFile(file);
});
// The one primary Scan button: context/scope computed fresh on every
// click (see scanScopeInfo()), always a forced fresh check regardless of
// any existing result -- no more silent "nothing to test, use Retest to
// force" (that message now only ever applies to the two Advanced-Mode-only
// specialized tools below, where it's accurate rather than confusing).
el('btnScan').addEventListener('click', () => {
  const scope = scanScopeInfo();
  if (scope.entries.length === 0) {
    el('progress').textContent = i18n.t('nothingToScan');
    return;
  }
  runScan(scope.entries, { forceRetest: true });
});
// Advanced Mode only: specialized tools for the two cases the single Scan
// button no longer silently does on every click -- testing only what has
// no result yet, or only what previously failed.
el('btnScanUntested').addEventListener('click', () => {
  runScan(bookmarkEntries.filter((e) => !resultsByUrl[e.url]), { forceRetest: true });
});
el('btnRetestFailed').addEventListener('click', () => {
  const failedStatuses = new Set(['not-found', 'gone', 'other-error', 'connection-failed']);
  const entries = bookmarkEntries.filter((e) => {
    const r = resultsByUrl[e.url];
    return r && failedStatuses.has(r.classification);
  });
  runScan(entries, { forceRetest: true });
});

function renderSortArrows() {
  // Arrows themselves are static markup (always both present); only the
  // header's aria-sort attribute changes, and CSS does the highlighting
  // off that -- this is also the accessible sort-state signal for AT.
  for (const col of SORTABLE_COLUMNS) {
    const ariaSort = sortColumn === col ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none';
    el(`${col}Header`).setAttribute('aria-sort', ariaSort);
  }
}
// First click on a header sorts A-Z; clicking the same header again flips
// to Z-A, and keeps toggling on every click after that. Clicking a
// different header switches to sorting by it, starting at A-Z.
for (const col of SORTABLE_COLUMNS) {
  el(`${col}Header`).addEventListener('click', () => {
    sortDirection = sortColumn === col && sortDirection === 'asc' ? 'desc' : 'asc';
    sortColumn = col;
    renderSortArrows();
    renderResultsTable();
  });
}

el('btnExpandAllFolders').addEventListener('click', () => {
  collapsedFolderKeys.clear();
  renderFolderTree();
});
el('btnCollapseAllFolders').addEventListener('click', () => {
  collapsedFolderKeys = new Set(foldertree.allFolderKeys(folderNodes));
  renderFolderTree();
});

el('btnRenameFolder').addEventListener('click', () => {
  if (!selectedFolder) return;
  el('renameFolderInput').value = selectedFolder.title;
  el('renameFolderRow').hidden = false;
  el('renameFolderInput').focus();
});
el('btnRenameFolderSave').addEventListener('click', () => {
  renameSelectedFolder(el('renameFolderInput').value);
});
el('btnRenameFolderCancel').addEventListener('click', () => {
  closeRenameFolderRow();
});
el('btnExportFolderHtml').addEventListener('click', () => {
  exportSelectedFolderBranch();
});

el('selectAllVisible').addEventListener('change', (e) => {
  const checked = e.target.checked;
  for (const entry of getFilteredEntries()) {
    if (checked) selectedIds.add(entry.id);
    else selectedIds.delete(entry.id);
  }
  renderActionBar();
  renderResultsTable();
});

el('simpleSearchFilter').addEventListener('input', (e) => {
  searchQuery = e.target.value;
  renderResultsTable();
});

el('btnExportHtml').addEventListener('click', () => exportAllEntries('html'));
el('btnExportJson').addEventListener('click', () => exportAllEntries('json'));
el('btnExportWorkingHtml').addEventListener('click', () => exportWorkingCollection('html'));
el('btnExportWorkingJson').addEventListener('click', () => exportWorkingCollection('json'));

// --- Action bar: the one place selection turns into an actual action. ---
el('btnExportSelectedHtml').addEventListener('click', () => exportSelected('html'));
el('btnExportSelectedJson').addEventListener('click', () => exportSelected('json'));
el('btnDeleteSelected').addEventListener('click', () => deleteSelected());
el('btnClearSelection').addEventListener('click', () => {
  selectedIds = new Set();
  renderActionBar();
  renderResultsTable();
  renderDuplicates();
});
el('btnUndoDelete').addEventListener('click', () => undoDeletion());

el('btnSelectGroup').addEventListener('click', () => {
  for (const id of getGroupMemberIds()) selectedIds.add(id);
  renderActionBar();
  renderResultsTable();
});
el('btnCopyUrls').addEventListener('click', copyUrls);
el('btnCopyTitlesUrls').addEventListener('click', copyTitlesAndUrls);
el('btnBackupSelected').addEventListener('click', backupSelectedGroup);

el('btnAbout').addEventListener('click', () => el('aboutDialog').showModal());

// Language is resolved from the persisted setting (shared with the local
// backend's on-disk settings.json via the storage adapter above) before
// the very first render, same ordering guarantee as dashboard.js's init()
// -- otherwise the initial paint would briefly flash the system-resolved
// language before a persisted explicit choice took over.
async function boot() {
  const languagePref = await storage.getSetting('language', 'system');
  i18n.setLanguage(languagePref);
  el('languageSelect').value = languagePref;
  document.documentElement.lang = i18n.language;
  applyStaticI18n();
  applyMode();

  // Theme: 'system' (default, never explicitly set) continues following
  // prefers-color-scheme entirely via CSS. An explicit 'light'/'dark'
  // choice from the toggle button overrides it.
  const themePref = await storage.getSetting('theme', 'system');
  if (themePref === 'light' || themePref === 'dark') {
    document.documentElement.dataset.theme = themePref;
  }
  const systemIsDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const effectiveDark = themePref === 'dark' || (themePref === 'system' && systemIsDark);
  el('themeIcon').setAttribute('href', effectiveDark ? '#i-moon' : '#i-sun');

  renderDonationFooter(document.getElementById('donationFooter'));
  renderAbout(el('aboutDialog'), { logoSrc: '/icons/icon128.png' });
  updateScanBar = buildScanBar(el('scanBar'), {
    frogIconSrc: '/icons/icon48.png',
    onStopClick: () => { scanStopRequested = true; },
  });
  setupSidebarResize(el('sidebarResizer'), el('folderCol'));
  setupColumnResize();
}

/* ---------------- Stage 5B: adjustable sidebar / column widths ----------
   Pure presentation, no persistence -- widths reset to CSS defaults on
   every fresh load. Mirrors the extension's dashboard.js implementation. */
function setupSidebarResize(resizer, col) {
  let dragging = false;
  let startX = 0;
  let startW = 0;
  resizer.addEventListener('mousedown', (e) => {
    dragging = true;
    startX = e.clientX;
    startW = col.getBoundingClientRect().width;
    resizer.classList.add('dragging');
    e.preventDefault();
  });
  window.addEventListener('mousemove', (e) => {
    if (!dragging) return;
    col.style.width = `${Math.max(140, Math.min(420, startW + (e.clientX - startX)))}px`;
  });
  window.addEventListener('mouseup', () => {
    if (!dragging) return;
    dragging = false;
    resizer.classList.remove('dragging');
  });
}

function setupColumnResize() {
  let active = null;
  let startX = 0;
  let startW = 0;
  document.querySelectorAll('.col-resize-handle').forEach((handle) => {
    handle.addEventListener('click', (e) => e.stopPropagation());
    handle.addEventListener('mousedown', (e) => {
      active = handle.closest('th');
      startX = e.clientX;
      startW = active.getBoundingClientRect().width;
      handle.classList.add('dragging');
      e.preventDefault();
      e.stopPropagation();
    });
  });
  window.addEventListener('mousemove', (e) => {
    if (!active) return;
    active.style.width = `${Math.max(40, startW + (e.clientX - startX))}px`;
  });
  window.addEventListener('mouseup', () => {
    document.querySelectorAll('.col-resize-handle.dragging').forEach((h) => h.classList.remove('dragging'));
    active = null;
  });
}

boot();
