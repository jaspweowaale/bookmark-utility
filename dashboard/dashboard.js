import * as bk from '../src/bookmarks.js';
import { findDuplicates } from '../src/duplicates.js';
import * as linktest from '../src/linktest.js';
import * as storage from '../src/storage.js';
import * as importexport from '../src/importexport.js';
import { simpleStatus } from '../src/simplelabels.js';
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

// Stage 5B: the main workspace's 5-way status-filter pill row. Same 8 raw
// classifications partitioned two different ways depending on mode -- the
// Advanced grouping (Working/Confirmed Dead/Redirected/Other/Untested) vs.
// Simple mode reusing src/simplelabels.js's own five buckets
// (Working/Redirected/Not checked/Dead link-confirmed/Could not verify) --
// never a crude Working/Broken binary. The underlying raw classes feeding
// statusFilterSet are identical in spirit (every raw class belongs to
// exactly one bucket per mode); only the label text and exact grouping of
// the "other/could-not-verify/not-checked" tail differs, matching what
// simpleStatus() already shows per-row in Simple mode.
const ADVANCED_FILTER_BUCKETS = [
  { key: 'working', classes: ['working'], labelKey: 'working' },
  { key: 'dead', classes: ['not-found', 'gone'], labelKey: 'confirmedDead', dead: true },
  { key: 'redirected', classes: ['redirected'], labelKey: 'redirected' },
  { key: 'other', classes: ['other-error', 'connection-failed', 'skipped'], labelKey: 'statusOther', titleKey: 'statusOtherTitle' },
  { key: 'untested', classes: ['untested'], labelKey: 'untested' },
];
const SIMPLE_FILTER_BUCKETS = [
  { key: 'working', classes: ['working'], labelKey: 'working' },
  { key: 'redirected', classes: ['redirected'], labelKey: 'redirected' },
  { key: 'notChecked', classes: ['skipped', 'untested'], labelKey: 'notChecked' },
  { key: 'dead', classes: ['not-found', 'gone'], labelKey: 'deadConfirmed', dead: true },
  { key: 'couldNotVerify', classes: ['other-error', 'connection-failed'], labelKey: 'couldNotVerify' },
];

const MANUAL_KEYS = { unverified: 'manualUnverified', ok: 'manualOk', broken: 'manualBroken' };
const manualLabel = (state) => i18n.t(MANUAL_KEYS[state] || 'manualUnverified');

let flatEntries = [];
let bookmarkEntries = [];
let resultsByUrl = {};
let manualVerificationByUrl = {};
let categoryAssignmentsById = {}; // { [bookmarkId]: { id, category, assignedAt } } -- manual website-activity-category overrides, see src/categories.js's effectiveCategory()
let categoryCustomEditingId = null; // id of the single row currently showing the "Other..." custom-category text input, or null
let duplicateGroups = [];
let duplicateCountByUrl = new Map();
let selectedFolder = null; // folder node {id, parentId, title, fullPath, children}, or null for "all" -- id is the stable identifier this is keyed by; title/path are never used for matching
let selectedBranchFolderIds = null; // Set of folder ids in the selected folder's own branch (itself + every descendant folder), or null when nothing is selected; see recomputeSelectedBranchFolderIds()
let selectedIds = new Set();
let searchText = '';
let statusFilterSet = new Set();
let testRunActive = false;
let stopRequested = false;
let autoRemoveEnabled = false;
let reviewWorkspaceItems = [];
let uiMode = 'simple'; // 'simple' | 'advanced' — never persisted; every load/switch-to-Simple resets this
let folderNodes = [];
let collapsedFolderKeys = new Set(); // collapsed by default -- reseeded to "all" on every fresh tree build
let editingEntryId = null; // id of the single row currently in edit mode, or null
let sortColumn = null; // null | 'title' | 'folder' | 'url' | 'status' | 'manual'
let sortDirection = null; // null | 'asc' | 'desc' -- table display order only, see renderResultsTable()
let pendingLanguage = null; // a language change requested while busy (scan/edit/modal) -- applied once idle, see maybeApplyPendingLanguage()
let scanProgress = null; // current src/scanprogress.js state object for the in-progress/last-finished scan, or null before any scan has run
let scanActivityUrl = null; // URL most recently dispatched (not yet necessarily completed), for the scan bar's "currently checking" line
let scanTickInterval = null; // re-renders the scan bar's elapsed-time text on a timer, since onResult alone can go quiet for seconds on a slow/hung request
let updateScanBar = null; // set once in init() by buildScanBar()

// --- Stage 2: interactive statistics / shared groups ---
// activeGroup: the single "currently entered" group, or null for "all
// bookmarks" -- mutually exclusive with nothing else; entering any group
// (folder, unique URL, or duplicate group) replaces whatever was active
// before. type 'folder' keeps using selectedFolder/selectedBranchFolderIds/
// matchesFolder exactly as before (folder membership is a branch, not a
// flat partition); types 'url' and 'duplicate' carry their own materialized
// `ids` Set (bookmark ids, never URLs -- stable across a title/URL edit).
let activeGroup = null; // { type: 'folder'|'url'|'duplicate', key, label, ids: Set<string>|null } | null
let groupListView = null; // null | 'folders' | 'uniqueUrls' | 'duplicates' -- which stat-click picker list is shown in place of the normal results view

const el = (id) => document.getElementById(id);

// Custom modal replacing native alert()/confirm(). Two reasons: (1) native
// dialogs are a real automation obstacle — a synthetic click/keypress
// cannot reliably accept them via CDP, confirmed repeatedly this session,
// whereas a plain DOM element is trivially scriptable; (2) consistent,
// non-blocking-to-the-renderer UI across browsers instead of the OS's own
// unstylable dialog. Same call-site semantics as before: showAlert()
// resolves once dismissed, showConfirm() resolves true/false.
function showAlert(message) {
  return new Promise((resolve) => {
    const overlay = el('modalOverlay');
    el('modalMessage').textContent = message;
    el('modalCancel').hidden = true;
    const okBtn = el('modalOk');
    overlay.hidden = false;
    okBtn.focus();
    function onOk() {
      overlay.hidden = true;
      okBtn.removeEventListener('click', onOk);
      resolve();
      maybeApplyPendingLanguage();
    }
    okBtn.addEventListener('click', onOk);
  });
}

function showConfirm(message) {
  return new Promise((resolve) => {
    const overlay = el('modalOverlay');
    el('modalMessage').textContent = message;
    const cancelBtn = el('modalCancel');
    const okBtn = el('modalOk');
    cancelBtn.hidden = false;
    overlay.hidden = false;
    okBtn.focus();
    function cleanup(result) {
      overlay.hidden = true;
      okBtn.removeEventListener('click', onOk);
      cancelBtn.removeEventListener('click', onCancel);
      resolve(result);
      maybeApplyPendingLanguage();
    }
    function onOk() { cleanup(true); }
    function onCancel() { cleanup(false); }
    okBtn.addEventListener('click', onOk);
    cancelBtn.addEventListener('click', onCancel);
  });
}

/* ---------------- Language ---------------- */

// A scan/test run, an open modal, or an in-progress row edit are the only
// states where swapping every rendered string mid-action could plausibly
// confuse or interrupt something the user is doing -- everything else
// (table filters, tab selection, folder selection) is safe to re-render
// under at any time. Rather than block the control, the requested language
// is queued and applied automatically the moment the blocking state ends
// (scan finishes/stops, modal closes, edit is saved or cancelled) -- no
// reload, no data loss, per LOCALIZATION_PLAN.md step 3.
function isBusy() {
  return testRunActive || editingEntryId !== null || !el('modalOverlay').hidden;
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
    el('languageNotice').hidden = false;
    el('languageNotice').textContent = i18n.t('languageChangeDeferred');
    return;
  }
  i18n.setLanguage(value);
  el('languageSelect').value = value;
  document.documentElement.lang = i18n.language;
  el('languageNotice').hidden = true;
  await storage.setSetting('language', value);
  applyStaticI18n();
  applyMode();
  renderStatusFilterPills();
  renderCounters();
  renderAnalyticsSubnav();
  renderAnalytics();
  renderGroupHeader();
  renderGroupListPanel();
  renderMoveFolderOptions();
  renderResultsTable();
  renderDuplicates();
  renderReviewWorkspace();
  loadBackupsList();
  renderDonationFooter(document.getElementById('donationFooter'));
  renderAbout(el('aboutDialog'), { logoSrc: '../icons/icon128.png' });
}

// Applies the current language to every element carrying a data-i18n*
// attribute -- the static markup in dashboard.html. Dynamically-built rows
// (table cells, folder tree, duplicate groups, etc.) call i18n.t() directly
// at construction time instead; this only ever touches the static shell.
function applyStaticI18n() {
  for (const node of document.querySelectorAll('[data-i18n]')) node.textContent = i18n.t(node.dataset.i18n);
  for (const node of document.querySelectorAll('[data-i18n-placeholder]')) node.placeholder = i18n.t(node.dataset.i18nPlaceholder);
  for (const node of document.querySelectorAll('[data-i18n-title]')) node.title = i18n.t(node.dataset.i18nTitle);
}

async function init() {
  const languagePref = await storage.getSetting('language', 'system');
  i18n.setLanguage(languagePref);
  el('languageSelect').value = languagePref;
  document.documentElement.lang = i18n.language;
  applyStaticI18n();

  // Theme: 'system' (default, never explicitly set) continues following
  // prefers-color-scheme entirely via CSS, same as before this stage. An
  // explicit 'light'/'dark' choice from the toggle button overrides it.
  const themePref = await storage.getSetting('theme', 'system');
  if (themePref === 'light' || themePref === 'dark') {
    document.documentElement.dataset.theme = themePref;
  }
  const systemIsDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const effectiveDark = themePref === 'dark' || (themePref === 'system' && systemIsDark);
  el('themeIcon').setAttribute('href', effectiveDark ? '#i-moon' : '#i-sun');

  const tree = await bk.getFullTree();
  flatEntries = bk.flatten(tree);
  bookmarkEntries = flatEntries.filter((e) => !e.isFolder && e.url);
  rebuildFolderTree();

  resultsByUrl = await storage.getResultsByUrl();
  const manualAll = await storage.manualVerification.getAll();
  manualVerificationByUrl = {};
  for (const m of manualAll) manualVerificationByUrl[m.url] = m;
  categoryAssignmentsById = await storage.getCategoryAssignmentsById();

  recomputeDuplicates();
  // Neither of these is read from storage on load, by design: every start
  // of the application is Simple mode with auto-remove off, never a
  // restored prior choice. See applyMode() for why resetting lives there
  // rather than only here.
  autoRemoveEnabled = false;
  uiMode = 'simple';

  reviewWorkspaceItems = await storage.reviewWorkspace.getAll();

  applyMode();
  renderFolderTree();
  updateFolderActionButtons();
  renderStatusFilterPills();
  renderCounters();
  renderAnalyticsSubnav();
  renderAnalytics();
  renderGroupHeader();
  renderGroupListPanel();
  renderResultsTable();
  renderDuplicates();
  renderReviewWorkspace();
  await loadBackupsList();
  renderDonationFooter(document.getElementById('donationFooter'));
  renderAbout(el('aboutDialog'), { logoSrc: '../icons/icon128.png' });
  el('btnAbout').addEventListener('click', () => el('aboutDialog').showModal());
  updateScanBar = buildScanBar(el('scanBar'), {
    frogIconSrc: '../icons/icon48.png',
    onStopClick: () => { stopRequested = true; },
  });
  wireEvents();
  setupSidebarResize(el('sidebarResizer'), el('folderCol'));
  setupColumnResize();
}

/* ---------------- Mode (Simple/Advanced) ---------------- */

function activateTab(tabName) {
  document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === tabName));
  document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === `tab-${tabName}`));
}

function applyMode() {
  document.documentElement.dataset.mode = uiMode;
  document.querySelectorAll('#modeToggle button[data-mode]').forEach((b) => {
    b.classList.toggle('active', b.dataset.mode === uiMode);
  });
  // Advanced-only tabs (Duplicates, Import/Export, Backups & Settings) are
  // hidden by CSS in Simple mode, but if one was already active when the
  // user switches, force back to Results so nothing hidden stays "active".
  const activeBtn = document.querySelector('.tab-btn.active');
  if (uiMode === 'simple' && activeBtn && activeBtn.classList.contains('advanced-only')) {
    activateTab('results');
  }
  // Entering Simple mode resets auto-remove to OFF — a real reset of the
  // value itself, not just gating it (maybeAutoRemove/removeEntries/
  // flagSelected/unflagSelected still also gate on live uiMode as a second,
  // independent layer at the actual mutation point). Runs here, not only in
  // init(), so this one place covers both "fresh load" (uiMode is always
  // 'simple' at init) and "switched to Simple mid-session". Synchronous —
  // no `await` before or after this assignment in the only caller that
  // changes mode (the click handler below) — so no in-flight scan result
  // can observe a half-applied state; it sees either the old value or this
  // one, never a mix (JS run-to-completion).
  if (uiMode === 'simple') {
    autoRemoveEnabled = false;
    el('autoRemoveToggle').checked = false;
  }
}

function recomputeDuplicates() {
  duplicateGroups = findDuplicates(bookmarkEntries);
  duplicateCountByUrl = new Map();
  for (const g of duplicateGroups) duplicateCountByUrl.set(g.url, g.entries.length);
}

/* ---------------- Folder tree ---------------- */

// Rebuilds the tree AND resets collapse state to "all collapsed" -- called
// only when the underlying bookmark tree itself changes (init, import,
// after a removal/recovery), never on a plain re-render, so a user's
// expand/collapse clicks survive selecting a different folder or finishing
// a scan.
function rebuildFolderTree() {
  folderNodes = foldertree.buildFolderTree(flatEntries);
  collapsedFolderKeys = new Set(foldertree.allFolderKeys(folderNodes));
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
  renderMoveFolderOptions();
}

// Recomputes which folder ids count as "inside the current selection" --
// the selected folder itself plus every descendant folder, by id, never by
// name/path (so two folders sharing a title, anywhere, are never
// conflated). Reused as-is for branch export (collectBranch returns the
// full entries, this just keeps the folder-id subset for the cheap
// per-row matchesFolder() check below).
function recomputeSelectedBranchFolderIds() {
  selectedBranchFolderIds = selectedFolder
    ? new Set(foldertree.collectBranch(flatEntries, selectedFolder.id).filter((e) => e.isFolder).map((e) => e.id))
    : null;
}

function closeRenameFolderRow() {
  el('renameFolderRow').hidden = true;
}

function updateFolderActionButtons() {
  el('btnRenameFolder').disabled = !selectedFolder;
  el('btnExportFolderHtml').disabled = !selectedFolder;
}

function selectFolder(node) {
  selectedFolder = node;
  recomputeSelectedBranchFolderIds();
  closeRenameFolderRow();
  updateFolderActionButtons();
  // Clicking a folder's name both selects it AND expands it (reveals its
  // own children) -- a separate action from the arrow, which only
  // toggles expansion without changing selection (see renderFolderTree's
  // onToggle). "All folders" (node === null) has no key to expand.
  if (node) collapsedFolderKeys.delete(node.key);
  // Folder selection IS the folder "group" -- entering one via the sidebar
  // or via the Folders stat-click list both land here, and either clears
  // or (re)establishes activeGroup the same way. Selecting "All folders"
  // (node === null) is exactly the same as showAllBookmarks()'s folder half.
  activeGroup = node ? { type: 'folder', key: node.id, label: node.title, ids: null } : null;
  groupListView = null;
  renderFolderTree();
  renderGroupHeader();
  renderGroupListPanel();
  renderResultsTable();
}

function matchesFolder(entry) {
  return !selectedFolder || selectedBranchFolderIds.has(entry.parentId);
}

// True iff entry belongs to the single currently-active group (folder,
// unique URL, or duplicate group), or always true when nothing is active
// ("all bookmarks"). This is the one thing getFilteredRows() consults for
// group membership -- search/status/simple-dead-only filters below are a
// separate, narrower "visible" layer on top, never the other way around
// (see CONSOLIDATED spec section 3: "distinguish group membership, visible
// bookmarks and selected bookmarks").
function matchesActiveGroup(entry) {
  if (!activeGroup) return true;
  if (activeGroup.type === 'folder') return matchesFolder(entry);
  return activeGroup.ids.has(entry.id);
}

// Every bookmark id that is a FULL MEMBER of the active group, ignoring any
// secondary search/status filter currently narrowing what's visible -- the
// basis for "Select Entire Group". Falls back to every bookmark when no
// group is active, so the same button sensibly means "select everything"
// at the top level too.
function getGroupMemberIds() {
  if (!activeGroup) return bookmarkEntries.map((e) => e.id);
  if (activeGroup.type === 'folder') return bookmarkEntries.filter(matchesFolder).map((e) => e.id);
  return [...activeGroup.ids];
}

/* ---------------- Context-aware single Scan button ----------------
   One button, one label, one scope -- computed fresh on every call, never
   silently narrowed by search text or status filters. Precedence: an
   explicit individual selection always wins; otherwise a selected folder
   (itself represented as activeGroup.type === 'folder', see selectFolder());
   otherwise any other active group (a clicked stat/filter pill, duplicate
   group, etc.); otherwise everything. Mirrors portable-ui/app.js's
   identical scanScopeInfo()/updateScanButton(). */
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
  const btn = el('btnTestAll');
  if (!btn) return;
  const scope = scanScopeInfo();
  const n = scope.entries.length;
  btn.querySelector('span').textContent = i18n.t(SCAN_LABEL_KEYS[scope.kind]);
  btn.title = i18n.t(SCAN_TOOLTIP_KEYS[scope.kind], { n: i18n.number(n), name: scope.name });
}

// Shared fallback used by Copy URLs / Copy Titles+URLs / Backup Selected:
// operate on the current selection if anything is selected, otherwise fall
// back to the whole active group (or everything, if no group) -- the same
// "selected, else filtered" pattern exportFiltered() already uses.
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

// Entering a Unique URL or Duplicate group from the stat-click list. Folder
// selection is cleared first so the two "kinds" of group never overlap or
// leave a stale folder highlighted in the sidebar.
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
  // Analytics-entered groups get a SECOND, more specific return control in
  // addition to the universal "All Bookmarks" one below -- per the Stage 3
  // spec's "navigation back to Analytics" requirement.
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

/* ---------------- Stage 3: interactive analytics ---------------- */

// Maps a bucket's language-neutral key (src/analytics.js/src/groups.js
// carry no i18n by design) to display text -- same flat-lookup pattern
// STATUS_KEYS/MANUAL_KEYS above already use. Raw domain/extension/
// subdomain strings (e.g. ".com", "github.com", "www") have no entry here
// and pass through unchanged -- they already read fine as-is.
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
// Built-in category keys translate via the lookup above; a user-defined
// custom category name (never in CATEGORY_LABEL_KEYS) passes through
// verbatim -- it has no translation, it IS the display text the user typed.
function categoryLabel(key) {
  const i18nKey = CATEGORY_LABEL_KEYS[key];
  return i18nKey ? i18n.t(i18nKey) : String(key);
}

// 'unknown' and '(other)' (from capGroups) need translating; every other
// key is already a human-readable country name (geographyDistribution's
// own labelFn already resolved ISO codes to names -- see src/geography.js).
function geoLabel(group) {
  if (group.key === 'unknown') return i18n.t('geoUnknown');
  if (group.key === '(other)') return i18n.t('analyticsOtherLabel');
  return group.label;
}

// One entry per required Stage 3 distribution. `compute` receives the
// shared ctx (current bookmarkEntries/resultsByUrl/duplicateGroups/
// flatEntries) so every section reads the exact same live data
// renderCounters() does, never a stale snapshot.
// Stage 5B follow-up: each section now carries a `group` tag matching the
// approved Stage 5A sub-nav (Overview/Domains/Geography/Categories) --
// renderAnalytics() filters by the active group and shows only one at a
// time. The sections themselves (compute/chart/labelFor) are completely
// unchanged; this is purely a display-grouping addition, no analytics
// engine changes.
const ANALYTICS_SECTIONS = [
  { type: 'domainExt', group: 'domains', titleKey: 'analyticsDomainExt', chart: 'donut', compute: (ctx) => capGroups(domainExtensionDistribution(ctx.bookmarkEntries), 8) },
  { type: 'registeredDomain', group: 'domains', titleKey: 'analyticsRegisteredDomain', chart: 'bar', compute: (ctx) => capGroups(registeredDomainDistribution(ctx.bookmarkEntries), 12) },
  { type: 'subdomain', group: 'domains', titleKey: 'analyticsSubdomain', chart: 'donut', compute: (ctx) => capGroups(subdomainDistribution(ctx.bookmarkEntries), 8) },
  { type: 'topDomains', group: 'domains', titleKey: 'analyticsTopDomains', chart: 'bar', compute: (ctx) => topDomains(ctx.bookmarkEntries).slice(0, 10) },
  { type: 'health', group: 'overview', titleKey: 'analyticsHealth', chart: 'donut', compute: (ctx) => healthDistribution(ctx.bookmarkEntries, ctx.resultsByUrl) },
  { type: 'duplicates', group: 'overview', titleKey: 'analyticsDuplicates', chart: 'donut', compute: (ctx) => duplicateDistribution(ctx.bookmarkEntries, ctx.duplicateGroups) },
  { type: 'folderSize', group: 'overview', titleKey: 'analyticsFolderSize', chart: 'bar', compute: (ctx) => folderSizeDistribution(ctx.bookmarkEntries, ctx.flatEntries) },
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
  const ctx = { bookmarkEntries, resultsByUrl, duplicateGroups, flatEntries, categoryAssignmentsById };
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
      // it (not stacked below) -- geo-split is purely a layout wrapper
      // around the same two containers/calls as before; renderWorldMap()/
      // renderBarChart() themselves are untouched.
      const split = document.createElement('div');
      split.className = 'geo-split';

      // The map covers the common, easy-to-click-on-a-shape countries; the
      // list beside it (same labelFor/percent, same click handler) is the
      // explicit fallback for small countries/territories a world map at
      // this size can't realistically be clicked on -- same data, two
      // complementary entry points into the same group.
      const mapContainer = document.createElement('div');
      mapContainer.className = 'worldmap-container';
      renderWorldMap(mapContainer, { geoJsonUrl: '../src/data/ne_50m_admin0_countries.geojson', groups, onSelect, noDataLabel: i18n.t('analyticsNoData') });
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

// Entering a chart segment/bar/legend entry -- always clears any folder
// selection first (same as enterUrlGroup()) so there is only ever one
// active group, switches to the Results tab so the filtered table is
// immediately visible, and never touches a single bookmark.
function enterAnalyticsGroup(type, group) {
  selectedFolder = null;
  recomputeSelectedBranchFolderIds();
  closeRenameFolderRow();
  updateFolderActionButtons();
  activeGroup = { type: `analytics:${type}`, key: group.key, label: analyticsGroupLabel(group), ids: new Set(group.entries.map((e) => e.id)), source: 'analytics' };
  groupListView = null;
  activateTab('results');
  renderFolderTree();
  renderGroupHeader();
  renderGroupListPanel();
  renderResultsTable();
}

function returnToAnalytics() {
  selectedFolder = null;
  recomputeSelectedBranchFolderIds();
  closeRenameFolderRow();
  updateFolderActionButtons();
  activeGroup = null;
  groupListView = null;
  activateTab('analytics');
  renderFolderTree();
  renderGroupHeader();
  renderGroupListPanel();
  renderResultsTable();
  renderAnalytics();
}

/* ---------------- Stage 4: website activity category (manual + auto) ---------------- */

async function saveCategoryAssignment(id, category) {
  const record = { id, category, assignedAt: Date.now() };
  await storage.categoryAssignments.put(record);
  categoryAssignmentsById[id] = record;
  renderAnalytics();
}

// A per-row <select> of every known category (built-ins + unclassified +
// any custom category already in use) plus a trailing "Other..." option
// that swaps the cell to a plain text input -- same pattern this file
// already uses for renaming a folder (swap to an input, Save/Cancel)
// rather than a blocking native prompt().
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

// Flattens folderNodes depth-first with indentation, one clickable row per
// folder -- clicking reuses selectFolder() exactly as the sidebar tree does
// (same selection/branch/render machinery), so this list is just a second,
// flat entry point into the same existing folder-selection mechanism.
function renderFolderGroupList(panel) {
  const list = document.createElement('div');
  list.className = 'group-list';
  function walk(nodes, depth) {
    for (const node of nodes) {
      const branchFolderIds = new Set(foldertree.collectBranch(flatEntries, node.id).filter((e) => e.isFolder).map((e) => e.id));
      const count = bookmarkEntries.filter((e) => branchFolderIds.has(e.parentId)).length;
      const row = groupListItemRow('　'.repeat(depth) + node.title, count, () => selectFolder(node));
      list.appendChild(row);
      if (node.children.length > 0) walk(node.children, depth + 1);
    }
  }
  walk(folderNodes, 0);
  if (folderNodes.length === 0) {
    const empty = document.createElement('p');
    empty.textContent = i18n.t('noFolders');
    list.appendChild(empty);
  }
  panel.appendChild(list);
}

// Shared by the Unique URLs and Duplicate groups stat-click lists -- both
// are flat partitions keyed by URL (see src/groups.js), just with a
// different source list (every URL vs. only URLs with >1 entry).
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
  if (groupListView === 'folders') {
    renderFolderGroupList(panel);
  } else if (groupListView === 'uniqueUrls') {
    renderUrlGroupListPanel(panel, 'url', uniqueUrlGroups(bookmarkEntries));
  } else if (groupListView === 'duplicates') {
    renderUrlGroupListPanel(panel, 'duplicate', duplicateGroups.map((g) => ({ key: g.url, count: g.entries.length, entries: g.entries })));
  }
}

// Populates the "Move Selected to Folder" dropdown from the current folder
// tree -- called everywhere the folder tree itself is rebuilt/renamed, same
// call sites as renderFolderTree(). Preserves the previous selection when
// it still exists (e.g. after a rename, which changes a title but not an
// id), same pattern renderStatusFilterPills() already uses.
function renderMoveFolderOptions() {
  const select = el('moveFolderSelect');
  if (!select) return;
  const previousValue = select.value;
  select.textContent = '';
  const folders = flatEntries.filter((e) => e.isFolder && !(e.title === '' && e.path.length === 0));
  for (const f of folders) {
    const opt = document.createElement('option');
    opt.value = f.id;
    opt.textContent = bk.folderPathString(f) === '(root)' ? f.title : `${bk.folderPathString(f)} / ${f.title}`;
    select.appendChild(opt);
  }
  if (previousValue && folders.some((f) => f.id === previousValue)) select.value = previousValue;
}

// Renaming a folder changes only this in-memory snapshot and anything
// exported from it afterward -- it is NEVER written to chrome.bookmarks
// (no bk.updateTitle()/chrome.bookmarks.update() call anywhere in this
// function), so the real browser folder is untouched.
function renameSelectedFolder(newTitle) {
  const title = newTitle.trim();
  if (!selectedFolder || !title) return;
  const folder = flatEntries.find((e) => e.isFolder && e.id === selectedFolder.id);
  if (!folder) return;
  folder.title = title;
  // Refreshes every entry's cached ancestor-title `.path` (used only for
  // the Folder column's display text) so descendants of the renamed
  // folder stop showing its old name. Returns a new array of new
  // objects; nothing here touches chrome.bookmarks.
  flatEntries = foldertree.recomputePaths(flatEntries);
  bookmarkEntries = flatEntries.filter((e) => !e.isFolder && e.url);
  // Rebuilds the tree WITHOUT resetting collapse state (unlike
  // rebuildFolderTree(), which deliberately collapses everything on a
  // real tree change) -- a rename changes one node's title, not the
  // user's navigation state.
  folderNodes = foldertree.buildFolderTree(flatEntries);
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
// (or a whole path of titles) is never pulled in. Reads the live
// flatEntries snapshot, so a rename made via renameSelectedFolder() above
// is reflected; nothing here touches chrome.bookmarks.
function exportSelectedFolderBranch() {
  if (!selectedFolder) return;
  const branch = foldertree.collectBranch(flatEntries, selectedFolder.id);
  downloadFile('bookmarks-folder.html', importexport.generateNetscapeHtml(branch), 'text/html');
}

/* ---------------- Counters / filters ---------------- */

function renderCounters() {
  const container = el('counters');
  container.textContent = '';
  const totalFolders = flatEntries.filter((e) => e.isFolder).length;
  const stats = [
    [i18n.t('bookmarks'), bookmarkEntries.length, showAllBookmarks],
    [i18n.t('folders'), totalFolders, () => openGroupListView('folders')],
    [i18n.t('uniqueUrls'), uniqueUrlGroups(bookmarkEntries).length, () => openGroupListView('uniqueUrls')],
    [i18n.t('dupGroups'), duplicateGroups.length, () => openGroupListView('duplicates')],
  ];
  for (const [label, value, onClick] of stats) {
    // Clickable -- entering or clearing a group is pure navigation, never a
    // mutation: see matchesActiveGroup()/showAllBookmarks()/
    // openGroupListView() above, none of which touch chrome.bookmarks.
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'stat-link';
    btn.textContent = `${label}: ${i18n.number(value)}`;
    btn.addEventListener('click', onClick);
    container.appendChild(btn);
  }
}

function updateSelectedCount() {
  updateScanButton();
  const el2 = el('selectedCount');
  if (el2) el2.textContent = i18n.t('selected', { n: i18n.number(selectedIds.size) });
}

// Replaces the old advanced-only <select multiple> + simple-mode "dead
// only" checkbox with one pill row that works the same way in both modes
// (see ADVANCED_FILTER_BUCKETS/SIMPLE_FILTER_BUCKETS above). Counts are
// computed from the full bookmark set, same denominator as renderCounters()
// above, so nothing on screen can contradict anything else.
function renderStatusFilterPills() {
  const summaryRow = el('filterRowSummary');
  const detailRow = el('filterRowDetail');
  if (!summaryRow || !detailRow) return;
  summaryRow.textContent = '';
  detailRow.textContent = '';

  const buckets = uiMode === 'simple' ? SIMPLE_FILTER_BUCKETS : ADVANCED_FILTER_BUCKETS;
  const rawCount = (cls) => bookmarkEntries.filter((e) => effectiveStatus(e.url) === cls).length;
  const bucketCount = (bucket) => bucket.classes.reduce((sum, c) => sum + rawCount(c), 0);
  const bucketIsActive = (bucket) => bucket.classes.length > 0
    && bucket.classes.every((c) => statusFilterSet.has(c))
    && statusFilterSet.size === bucket.classes.length;

  for (const bucket of buckets) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'filter-pill' + (bucket.dead ? ' pill-dead' : '');
    btn.classList.toggle('active', bucketIsActive(bucket));
    if (bucket.titleKey) btn.title = i18n.t(bucket.titleKey);
    const label = document.createElement('span');
    label.textContent = i18n.t(bucket.labelKey) + ' ';
    const n = document.createElement('span');
    n.className = 'n';
    n.textContent = String(i18n.number(bucketCount(bucket)));
    btn.append(label, n);
    btn.addEventListener('click', () => {
      statusFilterSet = bucketIsActive(bucket) ? new Set() : new Set(bucket.classes);
      renderStatusFilterPills();
      renderResultsTable();
    });
    summaryRow.appendChild(btn);
  }

  // 8-way raw detail -- advanced-only, collapsed by default (see
  // filterExpandBtn wiring in wireEvents()).
  for (const cls of Object.keys(STATUS_KEYS)) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'filter-pill';
    btn.classList.toggle('active', statusFilterSet.has(cls));
    const label = document.createElement('span');
    label.textContent = statusLabel(cls) + ' ';
    const n = document.createElement('span');
    n.className = 'n';
    n.textContent = String(i18n.number(rawCount(cls)));
    btn.append(label, n);
    btn.addEventListener('click', () => {
      const next = new Set(statusFilterSet);
      if (next.has(cls)) next.delete(cls); else next.add(cls);
      statusFilterSet = next;
      renderStatusFilterPills();
      renderResultsTable();
    });
    detailRow.appendChild(btn);
  }
}

function effectiveStatus(url) {
  const r = resultsByUrl[url];
  return r ? r.classification : 'untested';
}

// The exact text shown as the Status cell's main line in the current mode
// (see renderStatusCellContent) -- Status-column sorting orders by this,
// not by the raw classification key, so it matches what the user actually
// sees and re-sorts correctly if the mode is switched.
function displayStatusText(result) {
  return uiMode === 'simple' ? simpleStatus(result).label : statusLabel(result ? result.classification : 'untested');
}

// Mirrors the label shown in the Manual check <select>, so sorting matches
// what the user sees there, same reasoning as displayStatusText() above.
function displayManualText(manual) {
  return manualLabel(manual ? manual.state : 'unverified');
}

// Text/number shown in each sortable column, keyed the same way as
// sortColumn, so the single comparator below can order by whichever header
// was clicked. http/time/tested return numbers (missing data sorts first,
// via -1) so a numeric comparator in renderResultsTable can order them
// correctly instead of comparing "100" < "99" as strings.
function sortKeyFor(column, row) {
  switch (column) {
    case 'title': return row.entry.title;
    case 'folder': return bk.folderPathString(row.entry);
    case 'url': return row.entry.url;
    case 'status': return displayStatusText(row.result);
    case 'manual': return displayManualText(row.manual);
    case 'category': return categoryLabel(effectiveCategory(row.entry, categoryAssignmentsById));
    case 'http': return row.result && row.result.httpStatus != null ? row.result.httpStatus : -1;
    case 'time': return row.result && row.result.responseTimeMs != null ? row.result.responseTimeMs : -1;
    case 'tested': return row.result ? row.result.timestamp : -1;
    default: return '';
  }
}
const NUMERIC_SORT_COLUMNS = new Set(['http', 'time', 'tested']);
// Title/Folder/URL/Status/Manual check were always sortable; http/time/
// tested/category are new "meaningful data column" sort targets added this
// stage (method/dup? stay unsortable -- low-cardinality flags, not useful
// to order by).
const SORTABLE_COLUMNS = ['title', 'folder', 'url', 'status', 'http', 'time', 'tested', 'manual', 'category'];

function getRows() {
  return bookmarkEntries.map((entry) => ({
    entry,
    result: resultsByUrl[entry.url] || null,
    dupCount: duplicateCountByUrl.get(entry.url) || 1,
    manual: manualVerificationByUrl[entry.url] || null,
  }));
}

function getFilteredRows() {
  const q = searchText.trim().toLowerCase();
  return getRows().filter((row) => {
    if (!matchesActiveGroup(row.entry)) return false;
    // One status-filter mechanism in both modes now -- see
    // renderStatusFilterPills()/ADVANCED_FILTER_BUCKETS/SIMPLE_FILTER_BUCKETS.
    if (statusFilterSet.size > 0 && !statusFilterSet.has(effectiveStatus(row.entry.url))) return false;
    if (q && !(row.entry.title.toLowerCase().includes(q) || row.entry.url.toLowerCase().includes(q))) return false;
    return true;
  });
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

/* ---------------- Results table ---------------- */

function renderResultsTable() {
  const tbody = el('resultsBody');
  tbody.textContent = '';
  // Column sort is a display-only reorder of the already-filtered rows --
  // getFilteredRows() itself is untouched, so exportFiltered() (which calls
  // it directly) and every other consumer keep their existing order and
  // behaviour regardless of whether a sortable header has been clicked.
  const rows = getFilteredRows();
  if (sortColumn) {
    const collator = i18n.collator();
    const numeric = NUMERIC_SORT_COLUMNS.has(sortColumn);
    rows.sort((a, b) => {
      const ka = sortKeyFor(sortColumn, a);
      const kb = sortKeyFor(sortColumn, b);
      const cmp = numeric ? ka - kb : collator.compare(ka, kb);
      return sortDirection === 'asc' ? cmp : -cmp;
    });
  }
  for (const row of rows) {
    tbody.appendChild(buildRow(row));
  }
}

function renderSortArrows() {
  // Arrows themselves are static markup (always both present); only the
  // header's aria-sort attribute changes, and CSS does the highlighting
  // off that -- this is also the accessible sort-state signal for AT.
  for (const col of SORTABLE_COLUMNS) {
    const ariaSort = sortColumn === col ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none';
    el(`${col}Header`).setAttribute('aria-sort', ariaSort);
  }
}

function buildRow(row) {
  const { entry, result, dupCount, manual } = row;
  const tr = document.createElement('tr');
  tr.dataset.id = entry.id;
  tr.dataset.url = entry.url;

  const tdCheck = document.createElement('td');
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.checked = selectedIds.has(entry.id);
  checkbox.addEventListener('change', () => {
    if (checkbox.checked) selectedIds.add(entry.id);
    else selectedIds.delete(entry.id);
    updateSelectedCount();
  });
  tdCheck.appendChild(checkbox);
  tr.appendChild(tdCheck);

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
  tdFolder.textContent = bk.folderPathString(entry);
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
  renderStatusCellContent(tdStatus, result);
  tr.appendChild(tdStatus);

  tr.classList.toggle('row-dead', linktest.isConfirmedBroken(result));

  const tdHttp = document.createElement('td');
  tdHttp.className = 'cell-http advanced-only';
  tdHttp.textContent = result && result.httpStatus != null ? String(result.httpStatus) : '';
  tr.appendChild(tdHttp);

  const tdMethod = document.createElement('td');
  tdMethod.className = 'cell-method advanced-only';
  tdMethod.textContent = result ? result.method : '';
  tr.appendChild(tdMethod);

  const tdTime = document.createElement('td');
  tdTime.className = 'cell-time advanced-only';
  tdTime.textContent = result && result.responseTimeMs != null ? String(result.responseTimeMs) : '';
  tr.appendChild(tdTime);

  const tdTested = document.createElement('td');
  tdTested.className = 'cell-tested advanced-only';
  tdTested.textContent = result ? i18n.date(new Date(result.timestamp)) : '';
  tr.appendChild(tdTested);

  const tdDup = document.createElement('td');
  tdDup.className = 'advanced-only';
  tdDup.textContent = dupCount > 1 ? `×${dupCount}` : '';
  tr.appendChild(tdDup);

  const tdManual = document.createElement('td');
  const select = document.createElement('select');
  for (const value of ['unverified', 'ok', 'broken']) {
    const opt = document.createElement('option');
    opt.value = value;
    opt.textContent = manualLabel(value);
    if ((manual ? manual.state : 'unverified') === value) opt.selected = true;
    select.appendChild(opt);
  }
  select.addEventListener('change', async () => {
    const record = { url: entry.url, state: select.value, verifiedAt: Date.now() };
    await storage.manualVerification.put(record);
    manualVerificationByUrl[entry.url] = record;
  });
  tdManual.appendChild(select);
  tr.appendChild(tdManual);

  tr.appendChild(buildCategoryCell(entry));

  const tdRetest = document.createElement('td');
  const retestBtn = document.createElement('button');
  retestBtn.textContent = i18n.t('retest');
  retestBtn.addEventListener('click', () => testEntries([entry], { forceRetest: true }));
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

  return tr;
}

// Title and/or URL -- preserves the bookmark's identity (id) and folder
// location (parentId/position); chrome.bookmarks.update() only ever
// changes the fields it's given. If the URL changed, resultsByUrl is
// keyed by URL, so the entry simply has no result under its new URL and
// renders as "Untested" on the next render -- no explicit reset needed,
// and nothing here auto-starts a retest (an explicit Retest click is
// still required, same as any other untested bookmark). The URL is saved
// exactly as typed -- no normalization, no silent rewriting.
async function saveEdit(entry, newTitle, newUrl) {
  const title = newTitle.trim();
  const url = newUrl.trim();
  if (!url) {
    await showAlert(i18n.t('emptyUrl'));
    return;
  }
  try {
    await bk.updateBookmark(entry.id, { title, url });
  } catch (err) {
    await showAlert(i18n.t('updateError', { error: err.message }));
    return;
  }
  entry.title = title;
  entry.url = url;
  editingEntryId = null;
  recomputeDuplicates();
  renderResultsTable();
  renderCounters();
  renderAnalytics();
  renderDuplicates();
  maybeApplyPendingLanguage();
}

// Renders the Status cell's content for the current mode. Simple mode shows
// only the plain-language label (see src/simplelabels.js) plus an optional
// non-technical explanation. Advanced mode shows the precise classification
// and, when present, the already-captured diagnostic detail (error message/
// timeout) that linktest.js records but no UI surfaced before — no new
// engine logic, just displaying data that already existed.
function renderStatusCellContent(td, result) {
  td.textContent = '';
  if (uiMode === 'simple') {
    const s = simpleStatus(result);
    const main = document.createElement('div');
    main.textContent = s.label;
    td.appendChild(main);
    if (s.explain) {
      const sub = document.createElement('div');
      sub.className = 'explain';
      sub.textContent = s.explain;
      td.appendChild(sub);
    }
    return;
  }
  const main = document.createElement('div');
  main.textContent = statusLabel(result ? result.classification : 'untested');
  td.appendChild(main);
  if (result && result.errorMessage) {
    const diag = document.createElement('div');
    diag.className = 'explain';
    diag.textContent = result.timedOut ? i18n.t('timeout', { error: result.errorMessage }) : result.errorMessage;
    td.appendChild(diag);
  } else if (result && result.classification === 'skipped') {
    // Previously bare "Skipped" with no reason in Advanced mode -- a
    // skipped result has skipReason/skipDetail, not errorMessage, so the
    // branch above never caught it. Reuses simpleStatus()'s explain text
    // (same wording Simple mode already shows) rather than re-deciding
    // the mapping a second time.
    const explain = simpleStatus(result).explain;
    if (explain) {
      const diag = document.createElement('div');
      diag.className = 'explain';
      diag.textContent = explain;
      td.appendChild(diag);
    }
  }
}

function updateRowDisplay(url) {
  for (const tr of el('resultsBody').children) {
    if (tr.dataset.url !== url) continue;
    const result = resultsByUrl[url];
    const statusCell = tr.querySelector('.cell-status');
    statusCell.className = `cell-status status-${result ? result.classification : 'untested'}`;
    renderStatusCellContent(statusCell, result);
    tr.classList.toggle('row-dead', linktest.isConfirmedBroken(result));
    tr.querySelector('.cell-http').textContent = result && result.httpStatus != null ? String(result.httpStatus) : '';
    tr.querySelector('.cell-method').textContent = result ? result.method : '';
    tr.querySelector('.cell-time').textContent = result && result.responseTimeMs != null ? String(result.responseTimeMs) : '';
    tr.querySelector('.cell-tested').textContent = result ? i18n.date(new Date(result.timestamp)) : '';
  }
}

/* ---------------- Testing ---------------- */

function ensureHostPermission() {
  return new Promise((resolve) => {
    chrome.permissions.contains({ origins: ['http://*/*', 'https://*/*'] }, (has) => {
      if (has) return resolve(true);
      chrome.permissions.request({ origins: ['http://*/*', 'https://*/*'] }, (granted) => resolve(granted));
    });
  });
}

// Disables every bulk scan-starting control while a scan is active, so a
// second click can't even reach the testRunActive guard in testEntries() --
// previously the guard caught it (no double-run ever actually happened) but
// the click still produced an interruptive "a test run is already in
// progress" alert. Per-row Retest buttons are intentionally left alone: a
// full table re-render per button would be needed to disable all of them
// too, and the existing guard+alert already prevents any real conflict.
function setScanButtonsDisabled(disabled) {
  el('btnTestAll').disabled = disabled;
  el('btnScanUntested').disabled = disabled;
  el('btnRetestFailed').disabled = disabled;
  // Stage 2 group operations -- new this stage, so (unlike the pre-existing
  // Remove/Flag/Export buttons, left exactly as they were) these are gated
  // against a running scan from the start, per the spec's "prevent
  // conflicting operations during active scans".
  el('btnSelectGroup').disabled = disabled;
  el('btnCopyUrls').disabled = disabled;
  el('btnCopyTitlesUrls').disabled = disabled;
  el('btnBackupSelected').disabled = disabled;
  el('btnMoveSelected').disabled = disabled;
}

async function testEntries(entries, { forceRetest = false } = {}) {
  if (testRunActive) {
    await showAlert(i18n.t('testRunning'));
    return;
  }
  if (entries.length === 0) return;
  const granted = await ensureHostPermission();
  if (!granted) {
    await showAlert(i18n.t('permissionDenied'));
    return;
  }

  const uniqueMap = new Map();
  for (const e of entries) {
    if (e.url && !uniqueMap.has(e.url)) uniqueMap.set(e.url, e);
  }
  let toTest = [...uniqueMap.keys()];
  if (!forceRetest) toTest = toTest.filter((u) => !resultsByUrl[u]);
  if (toTest.length === 0) {
    await showAlert(i18n.t('nothingTest'));
    return;
  }

  testRunActive = true;
  stopRequested = false;
  el('liveNotice').hidden = false;
  setScanButtonsDisabled(true);
  const total = toTest.length;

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
          updateRowDisplay(entry.url);
          maybeAutoRemove(entry.url, result);
          updateScanBar({ progress: scanProgress, status: 'scanning', activityUrl: scanActivityUrl });
        },
        shouldStop: () => stopRequested,
      }
    );
  } finally {
    // Read before resetting below, so the stopped-vs-completed distinction
    // in the status text reflects what actually happened during this run.
    const wasStopped = stopRequested;
    testRunActive = false;
    stopRequested = false;
    el('liveNotice').hidden = true;
    setScanButtonsDisabled(false);
    clearInterval(scanTickInterval);
    scanTickInterval = null;
    updateScanBar({ progress: scanProgress, status: wasStopped ? 'stopped' : 'completed', activityUrl: null });
    scanActivityUrl = null;
    maybeApplyPendingLanguage();
  }
}

async function maybeAutoRemove(url, result) {
  // Reads the live `uiMode`, not a value captured when the scan started.
  // If a scan began in Advanced mode with auto-remove on and the user
  // switches to Simple mode while it's still running, results that land
  // after the switch must not auto-remove — Simple mode must never
  // automatically modify or delete bookmarks, under any setting.
  if (uiMode === 'simple') return;
  if (!autoRemoveEnabled || !linktest.isConfirmedBroken(result)) return;
  const matches = bookmarkEntries.filter((e) => e.url === url);
  if (matches.length === 0) return;
  await removeEntries(matches, 'auto-remove-confirmed-broken');
}

/* ---------------- Flag / unflag / remove ---------------- */

async function flagSelected() {
  // Logic-level guard, not just a hidden button: Simple mode must never
  // modify a bookmark even if this were reached by something other than a
  // click on the (CSS-hidden) Advanced-only button.
  if (uiMode === 'simple') return;
  const entries = bookmarkEntries.filter((e) => selectedIds.has(e.id));
  let flagged = 0;
  try {
    for (const e of entries) {
      const result = resultsByUrl[e.url];
      if (!linktest.isConfirmedBroken(result) || bk.isFlagged(e.title)) continue;
      const newTitle = bk.flaggedTitle(result.classification, e.title);
      await bk.updateTitle(e.id, newTitle);
      await storage.flags.put({ id: e.id, originalTitle: e.title, classification: result.classification, flaggedAt: Date.now() });
      e.title = newTitle;
      flagged++;
    }
  } catch (err) {
    // Previously a failure here (e.g. a rejected chrome.bookmarks.update
    // call) was silent: no title change and no alert, which is exactly
    // the unresolved defect recorded from the 2026-12-02 session. Whatever
    // the original cause was, it should never again be invisible.
    renderResultsTable();
    await showAlert(i18n.t('flagError', { n: i18n.number(flagged), error: err.message }));
    return;
  }
  renderResultsTable();
  await showAlert(i18n.t('flagged', { n: i18n.number(flagged) }));
}

async function unflagSelected() {
  // Same logic-level guard as flagSelected() above.
  if (uiMode === 'simple') return;
  const entries = bookmarkEntries.filter((e) => selectedIds.has(e.id));
  let unflagged = 0;
  try {
    for (const e of entries) {
      const flagRecord = await storage.flags.get(e.id);
      if (!flagRecord) continue;
      await bk.updateTitle(e.id, flagRecord.originalTitle);
      await storage.flags.delete(e.id);
      e.title = flagRecord.originalTitle;
      unflagged++;
    }
  } catch (err) {
    renderResultsTable();
    await showAlert(i18n.t('unflagError', { n: i18n.number(unflagged), error: err.message }));
    return;
  }
  renderResultsTable();
  await showAlert(i18n.t('unflagged', { n: i18n.number(unflagged) }));
}

async function removeEntries(entries, reason) {
  // Simple mode may now remove bookmarks too (v0.1.1: selection and
  // cleanup are available in both modes) -- the safety guarantee is
  // explicit confirmation + an automatic backup before every removal
  // (both still unconditional below), not a blanket Simple-mode block.
  // auto-remove-after-test remains Advanced-only and forced off on
  // entering Simple mode (see applyMode()/maybeAutoRemove()) -- that is
  // the one removal path that stays gated, since it is the only one with
  // no per-action confirmation step.
  if (entries.length === 0) return;
  const items = entries.map((e) => ({ id: e.id, parentId: e.parentId, index: e.index, title: e.title, url: e.url }));
  await storage.createBackup(items, reason);
  // Each removal is isolated: if one chrome.bookmarks.remove call rejects
  // (e.g. the bookmark was already removed another way), the rest still
  // run, and only the IDs that actually succeeded are dropped from
  // in-memory state below — previously one failure here would throw
  // uncaught, silently leaving already-removed bookmarks still shown as
  // present. The backup above already covers every requested item either
  // way, so recovery is unaffected.
  const removedIds = new Set();
  const failures = [];
  for (const e of entries) {
    try {
      // eslint-disable-next-line no-await-in-loop
      await bk.removeBookmark(e.id);
      removedIds.add(e.id);
    } catch (err) {
      failures.push({ entry: e, error: err });
    }
  }
  flatEntries = flatEntries.filter((e) => !removedIds.has(e.id));
  bookmarkEntries = bookmarkEntries.filter((e) => !removedIds.has(e.id));
  for (const id of [...selectedIds]) if (removedIds.has(id)) selectedIds.delete(id);
  // A 'url'/'duplicate' group's membership is a materialized id Set (unlike
  // 'folder', which is computed live from matchesFolder()) -- without this,
  // a removed bookmark would keep inflating that group's displayed count.
  if (activeGroup && activeGroup.ids) {
    for (const id of removedIds) activeGroup.ids.delete(id);
  }
  recomputeDuplicates();
  renderResultsTable();
  renderCounters();
  renderAnalytics();
  renderDuplicates();
  renderGroupHeader();
  updateSelectedCount();
  await loadBackupsList();
  if (failures.length > 0) {
    await showAlert(i18n.t('recoverResult', { n: i18n.number(removedIds.size), failed: i18n.number(failures.length), error: failures.map((f) => f.error.message).join('; ') }));
  }
}

async function removeSelected() {
  const entries = bookmarkEntries.filter((e) => selectedIds.has(e.id));
  if (entries.length === 0) return;
  if (!(await showConfirm(i18n.t('removeConfirm', { n: i18n.number(entries.length) })))) return;
  await removeEntries(entries, 'manual-remove');
}

/* ---------------- Stage 2: shared group operations ---------------- */

async function copyUrls() {
  const entries = getSelectionOrGroupEntries();
  if (entries.length === 0) {
    await showAlert(i18n.t('nothingToCopy'));
    return;
  }
  try {
    await navigator.clipboard.writeText(formatUrlsList(entries));
    await showAlert(i18n.t('copiedUrls', { n: i18n.number(entries.length) }));
  } catch (err) {
    await showAlert(i18n.t('copyError', { error: err.message }));
  }
}

async function copyTitlesAndUrls() {
  const entries = getSelectionOrGroupEntries();
  if (entries.length === 0) {
    await showAlert(i18n.t('nothingToCopy'));
    return;
  }
  try {
    await navigator.clipboard.writeText(formatTitlesAndUrlsList(entries));
    await showAlert(i18n.t('copiedTitlesUrls', { n: i18n.number(entries.length) }));
  } catch (err) {
    await showAlert(i18n.t('copyError', { error: err.message }));
  }
}

// A non-destructive snapshot, reusing the EXACT same storage.createBackup()/
// recoverBackup()/Backups-tab infrastructure the pre-removal backup already
// uses -- the only difference is that nothing is removed here. Items carry
// parentId (the bookmark's real, still-live parent folder), so recovery
// recreates each one in its original folder -- "preserving folder
// hierarchy" falls out of reusing the existing item shape, not new logic.
async function backupSelectedGroup() {
  const entries = getSelectionOrGroupEntries();
  if (entries.length === 0) {
    await showAlert(i18n.t('nothingToBackup'));
    return;
  }
  const items = entries.map((e) => ({ id: e.id, parentId: e.parentId, index: e.index, title: e.title, url: e.url }));
  await storage.createBackup(items, 'manual-group-backup');
  await loadBackupsList();
  await showAlert(i18n.t('backedUp', { n: i18n.number(items.length) }));
}

// Extension-only -- chrome.bookmarks.move() has no portable-utility
// equivalent (there is no live bookmark store to move within there, only an
// in-memory working collection that already has its own reversible-
// exclusion model). Moves the current SELECTION (not the whole active
// group) -- unlike copy/backup, defaulting to "the whole group" for a
// structural relocation would be too easy to trigger by accident.
async function moveSelected() {
  const targetId = el('moveFolderSelect').value;
  if (!targetId) return;
  const entries = bookmarkEntries.filter((e) => selectedIds.has(e.id));
  if (entries.length === 0) {
    await showAlert(i18n.t('nothingToMove'));
    return;
  }
  let moved = 0;
  const failures = [];
  for (const e of entries) {
    if (e.parentId === targetId) continue;
    try {
      // eslint-disable-next-line no-await-in-loop
      await bk.moveBookmark(e.id, { parentId: targetId });
      e.parentId = targetId;
      moved++;
    } catch (err) {
      failures.push({ entry: e, error: err });
    }
  }
  flatEntries = foldertree.recomputePaths(flatEntries);
  bookmarkEntries = flatEntries.filter((e) => !e.isFolder && e.url);
  recomputeDuplicates();
  renderResultsTable();
  renderCounters();
  renderAnalytics();
  renderDuplicates();
  renderGroupHeader();
  if (failures.length > 0) {
    await showAlert(i18n.t('moveResult', { n: i18n.number(moved), failed: i18n.number(failures.length), error: failures.map((f) => f.error.message).join('; ') }));
  } else if (moved > 0) {
    await showAlert(i18n.t('moved', { n: i18n.number(moved) }));
  }
}

/* ---------------- Duplicates tab ---------------- */

function renderDuplicates() {
  const container = el('duplicatesList');
  container.textContent = '';
  duplicateGroups.forEach((group, groupIndex) => {
    const div = document.createElement('div');
    div.className = 'group';
    const h3 = document.createElement('h3');
    h3.textContent = group.url;
    div.appendChild(h3);

    const ul = document.createElement('ul');
    const radioName = `dupgroup-${groupIndex}`;
    for (const entry of group.entries) {
      const li = document.createElement('li');
      const radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = radioName;
      radio.value = entry.id;
      li.appendChild(radio);
      const label = document.createElement('span');
      label.textContent = ` ${i18n.t('keep', { item: `${bk.folderPathString(entry)} / ${entry.title}` })}`;
      li.appendChild(label);
      ul.appendChild(li);
    }
    div.appendChild(ul);

    const btn = document.createElement('button');
    btn.textContent = i18n.t('removeExcept');
    btn.addEventListener('click', async () => {
      const checked = ul.querySelector('input[type="radio"]:checked');
      if (!checked) {
        await showAlert(i18n.t('pickKeep'));
        return;
      }
      const keepId = checked.value;
      const toRemove = group.entries.filter((e) => e.id !== keepId);
      if (!(await showConfirm(i18n.t('removeDupConfirm', { n: i18n.number(toRemove.length) })))) return;
      await removeEntries(toRemove, 'duplicate-cleanup');
    });
    div.appendChild(btn);

    container.appendChild(div);
  });
}

/* ---------------- Import / export ---------------- */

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

function getExportEntries({ excludeBroken, excludeDuplicates, sourceEntries }) {
  const seenUrls = new Set();
  return sourceEntries.filter((e) => {
    if (e.isFolder) return true;
    if (excludeBroken && linktest.isExcludedAsBroken(resultsByUrl[e.url], manualVerificationByUrl[e.url])) return false;
    if (excludeDuplicates) {
      if (seenUrls.has(e.url)) return false;
      seenUrls.add(e.url);
    }
    return true;
  });
}

function exportAll(format) {
  const excludeBroken = el('exportExcludeBroken').checked;
  const excludeDuplicates = el('exportExcludeDuplicates').checked;
  const entries = getExportEntries({ excludeBroken, excludeDuplicates, sourceEntries: flatEntries });
  if (format === 'html') {
    downloadFile('bookmarks-export.html', importexport.generateNetscapeHtml(entries), 'text/html');
  } else {
    downloadFile('bookmarks-export.json', importexport.generateJsonBackup(entries.filter((e) => !e.isFolder), resultsByUrl), 'application/json');
  }
}

function exportFiltered(format) {
  const base = selectedIds.size > 0 ? getRows().filter((r) => selectedIds.has(r.entry.id)) : getFilteredRows();
  const flatOut = base.map((r) => ({ title: r.entry.title, url: r.entry.url, path: [], isFolder: false, dateAdded: r.entry.dateAdded }));
  if (format === 'html') {
    downloadFile('bookmarks-filtered.html', importexport.generateNetscapeHtml(flatOut), 'text/html');
  } else {
    downloadFile('bookmarks-filtered.json', importexport.generateJsonBackup(flatOut, resultsByUrl), 'application/json');
  }
}

async function handleImportFile(file) {
  const text = await file.text();
  let items;
  try {
    items = file.name.toLowerCase().endsWith('.json') ? importexport.parseJsonBackup(text) : importexport.parseNetscapeHtml(text);
  } catch (err) {
    await showAlert(i18n.t('parseError', { error: err.message }));
    return;
  }
  for (const item of items) {
    // eslint-disable-next-line no-await-in-loop
    await storage.reviewWorkspace.put(item);
  }
  reviewWorkspaceItems = await storage.reviewWorkspace.getAll();
  renderReviewWorkspace();
  await showAlert(i18n.t('reviewImported', { n: i18n.number(items.length) }));
}

function renderReviewWorkspace() {
  const container = el('reviewWorkspace');
  container.textContent = '';
  if (reviewWorkspaceItems.length === 0) {
    container.textContent = i18n.t('nothingImported');
    return;
  }
  const clearBtn = document.createElement('button');
  clearBtn.textContent = i18n.t('clearReview');
  clearBtn.addEventListener('click', async () => {
    await storage.reviewWorkspace.clear();
    reviewWorkspaceItems = [];
    renderReviewWorkspace();
  });
  container.appendChild(clearBtn);

  const ul = document.createElement('ul');
  for (const item of reviewWorkspaceItems) {
    const li = document.createElement('li');
    li.textContent = `${item.path && item.path.length ? item.path.join(' / ') + ' / ' : ''}${item.title} — ${item.url}`;
    ul.appendChild(li);
  }
  container.appendChild(ul);
}

/* ---------------- Backups ---------------- */

async function loadBackupsList() {
  const all = await storage.backups.getAll();
  const container = el('backupsList');
  container.textContent = '';
  if (all.length === 0) {
    container.textContent = i18n.t('noBackups');
    return;
  }
  for (const backup of all.slice().reverse()) {
    const div = document.createElement('div');
    div.className = 'backup-row';
    const when = document.createElement('span');
    when.className = 'when';
    when.textContent = i18n.date(new Date(backup.createdAt));
    const what = document.createElement('span');
    what.className = 'what';
    what.textContent = `${backup.reason} — ${backup.items.length}`;
    div.append(when, what);
    const btn = document.createElement('button');
    btn.className = 'btn restore';
    btn.innerHTML = '<svg class="icon"><use href="#i-restore"/></svg> ';
    btn.append(i18n.t('recover'));
    btn.addEventListener('click', () => recoverBackup(backup));
    div.appendChild(btn);
    container.appendChild(div);
  }
}

async function recoverBackup(backup) {
  if (!(await showConfirm(i18n.t('recoverConfirm', { n: i18n.number(backup.items.length) })))) return;
  let recovered = 0;
  const failures = [];
  for (const item of backup.items) {
    try {
      // eslint-disable-next-line no-await-in-loop
      await bk.createBookmark({ parentId: item.parentId, index: item.index, title: item.title, url: item.url });
      recovered++;
    } catch (err) {
      console.error('Recovery failed for', item, err);
      failures.push({ item, error: err });
    }
  }
  await reloadBookmarksTree();
  if (failures.length > 0) {
    // Previously a per-item failure here only reached the console — a user
    // not watching DevTools would see a partial recovery with no
    // explanation at all. The backup record itself is untouched by this
    // (still recoverable again), but they should know it was partial.
    await showAlert(i18n.t('recoverResult', { n: i18n.number(recovered), failed: i18n.number(failures.length), error: failures.map((f) => f.error.message).join('; ') }));
  }
}

async function reloadBookmarksTree() {
  const tree = await bk.getFullTree();
  flatEntries = bk.flatten(tree);
  bookmarkEntries = flatEntries.filter((e) => !e.isFolder && e.url);
  rebuildFolderTree();
  recomputeSelectedBranchFolderIds();
  recomputeDuplicates();
  // A full reload (recovery) reconstructs bookmarks with brand-new
  // Chromium-assigned ids -- any materialized 'url'/'duplicate' group id
  // Set from before this reload is now meaningless, same reasoning as
  // resetting collapse state on a real tree rebuild elsewhere in this file.
  selectedFolder = null;
  activeGroup = null;
  groupListView = null;
  renderFolderTree();
  renderGroupHeader();
  renderGroupListPanel();
  renderCounters();
  renderAnalytics();
  renderResultsTable();
  renderDuplicates();
}

/* ---------------- Wiring ---------------- */

function wireEvents() {
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => activateTab(btn.dataset.tab));
  });

  el('languageSelect').addEventListener('change', (e) => {
    applyLanguage(e.target.value);
  });

  el('modeToggle').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-mode]');
    if (!btn || btn.dataset.mode === uiMode) return;
    // Flip the in-memory mode synchronously — no `await` anywhere in this
    // handler — so any scan callback that fires in between sees the new
    // mode immediately. Mode is intentionally never persisted: every fresh
    // load starts in Simple regardless of what was last selected here.
    // The two modes partition the 8 raw classifications differently (see
    // ADVANCED_FILTER_BUCKETS/SIMPLE_FILTER_BUCKETS), so an active filter
    // selection is cleared on every mode switch rather than left as a
    // partial, unlabeled match against the new mode's buckets.
    uiMode = btn.dataset.mode;
    statusFilterSet = new Set();
    applyMode();
    renderStatusFilterPills();
    renderResultsTable();
  });

  el('search').addEventListener('input', (e) => {
    searchText = e.target.value;
    renderResultsTable();
  });

  // First click on a header sorts A-Z; clicking the same header again
  // flips to Z-A, and keeps toggling on every click after that. Clicking a
  // different header switches to sorting by it, starting at A-Z.
  for (const col of SORTABLE_COLUMNS) {
    el(`${col}Header`).addEventListener('click', () => {
      sortDirection = sortColumn === col && sortDirection === 'asc' ? 'desc' : 'asc';
      sortColumn = col;
      renderSortArrows();
      renderResultsTable();
    });
  }

  el('themeToggle').addEventListener('click', async () => {
    const current = document.documentElement.dataset.theme
      || (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    const next = current === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    el('themeIcon').setAttribute('href', next === 'dark' ? '#i-moon' : '#i-sun');
    await storage.setSetting('theme', next);
  });

  el('filterExpandBtn').addEventListener('click', (e) => {
    const detailRow = el('filterRowDetail');
    const expanded = detailRow.hidden;
    detailRow.hidden = !expanded;
    const btn = e.currentTarget;
    btn.setAttribute('aria-expanded', String(expanded));
    btn.querySelector('span').textContent = i18n.t(expanded ? 'fewerTechnicalFilters' : 'moreTechnicalFilters');
  });

  el('btnOpenImportView').addEventListener('click', () => {
    el('ieMenu').hidden = true;
    activateTab('importexport');
  });

  // Header/toolbar dropdown menus: a trigger button toggles its own menu
  // open; any click anywhere else (including on a menu action button,
  // which still runs its own handler first) closes every menu.
  function wireMenuToggle(btnId, menuId) {
    const btn = el(btnId);
    const menu = el(menuId);
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const wasHidden = menu.hidden;
      document.querySelectorAll('.menu').forEach((m) => { m.hidden = true; });
      menu.hidden = !wasHidden;
    });
  }
  wireMenuToggle('ieBtn', 'ieMenu');
  wireMenuToggle('scanMoreBtn', 'scanMoreMenu');
  wireMenuToggle('moveFolderBtn', 'moveFolderMenu');
  document.addEventListener('click', () => {
    document.querySelectorAll('.menu').forEach((m) => { m.hidden = true; });
  });

  // Contextual "i" help popovers -- replaces several permanent explanatory
  // paragraphs with the same text shown on demand instead.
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

  el('selectAll').addEventListener('change', (e) => {
    const ids = getFilteredRows().map((r) => r.entry.id);
    if (e.target.checked) ids.forEach((id) => selectedIds.add(id));
    else ids.forEach((id) => selectedIds.delete(id));
    renderResultsTable();
    updateSelectedCount();
  });
  el('btnSelectAllVisible').addEventListener('click', () => {
    for (const r of getFilteredRows()) selectedIds.add(r.entry.id);
    renderResultsTable();
    updateSelectedCount();
  });
  el('btnSelectConfirmedDead').addEventListener('click', () => {
    for (const r of getFilteredRows()) {
      if (linktest.isConfirmedBroken(r.result)) selectedIds.add(r.entry.id);
    }
    renderResultsTable();
    updateSelectedCount();
  });
  el('btnDeselectAll').addEventListener('click', () => {
    selectedIds.clear();
    renderResultsTable();
    updateSelectedCount();
  });

  // The one primary Scan button: context/scope computed fresh on every
  // click (see scanScopeInfo()), always a forced fresh check regardless of
  // any existing result -- no more silent "nothing to test, use Retest to
  // force" (that message now only applies to the two Advanced-Mode-only
  // specialized tools below, where it's accurate rather than confusing).
  el('btnTestAll').addEventListener('click', async () => {
    const scope = scanScopeInfo();
    if (scope.entries.length === 0) {
      await showAlert(i18n.t('nothingToScan'));
      return;
    }
    testEntries(scope.entries, { forceRetest: true });
  });
  // Advanced Mode only: specialized tools for the two cases the single
  // Scan button no longer silently does on every click -- testing only
  // what has no result yet, or only what previously failed.
  el('btnScanUntested').addEventListener('click', () => {
    testEntries(bookmarkEntries.filter((e) => !resultsByUrl[e.url]), { forceRetest: true });
  });
  el('btnRetestFailed').addEventListener('click', () => {
    const failedStatuses = new Set(['not-found', 'gone', 'other-error', 'connection-failed']);
    const entries = bookmarkEntries.filter((e) => failedStatuses.has(effectiveStatus(e.url)));
    testEntries(entries, { forceRetest: true });
  });
  el('btnOpenSelected').addEventListener('click', () => {
    for (const e of bookmarkEntries.filter((x) => selectedIds.has(x.id))) window.open(e.url, '_blank');
  });
  el('btnFlagSelected').addEventListener('click', flagSelected);
  el('btnUnflagSelected').addEventListener('click', unflagSelected);
  el('btnRemoveSelected').addEventListener('click', removeSelected);

  el('btnSelectGroup').addEventListener('click', () => {
    for (const id of getGroupMemberIds()) selectedIds.add(id);
    renderResultsTable();
    updateSelectedCount();
  });
  el('btnCopyUrls').addEventListener('click', copyUrls);
  el('btnCopyTitlesUrls').addEventListener('click', copyTitlesAndUrls);
  el('btnBackupSelected').addEventListener('click', backupSelectedGroup);
  el('btnMoveSelected').addEventListener('click', moveSelected);

  el('autoRemoveToggle').addEventListener('change', (e) => {
    // In-memory only, intentionally not persisted — every fresh load and
    // every switch into Simple mode resets this to OFF (see applyMode()).
    // Guard included for the same defense-in-depth reason as the mutation
    // functions: the checkbox is only reachable via a hidden Advanced-only
    // tab, but this makes it a no-op even if triggered another way.
    if (uiMode === 'simple') {
      e.target.checked = false;
      return;
    }
    autoRemoveEnabled = e.target.checked;
  });

  el('btnExportHtmlAll').addEventListener('click', () => exportAll('html'));
  el('btnExportJsonAll').addEventListener('click', () => exportAll('json'));
  el('btnExportHtmlFiltered').addEventListener('click', () => exportFiltered('html'));
  el('btnExportJsonFiltered').addEventListener('click', () => exportFiltered('json'));

  el('importFile').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (file) handleImportFile(file);
    e.target.value = '';
  });

  window.addEventListener('beforeunload', () => {
    stopRequested = true;
  });
}

/* ---------------- Stage 5B: adjustable sidebar / column widths ----------
   Pure presentation, no persistence (not decided either way at design
   time -- see STAGE5A_DESIGN_REQUIREMENTS.md's open items) -- widths reset
   to CSS defaults on every fresh load. */

// Adjustable folder sidebar -- both modes, since resizing navigation isn't
// "technical" the way per-column widths are.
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

// Adjustable column widths -- Advanced Mode only; the handles themselves
// are .advanced-only in the markup, so this never engages in Simple Mode.
function setupColumnResize() {
  let active = null;
  let startX = 0;
  let startW = 0;
  document.querySelectorAll('.col-resize-handle').forEach((handle) => {
    handle.addEventListener('click', (e) => e.stopPropagation()); // never trigger the header's own sort click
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

init();
