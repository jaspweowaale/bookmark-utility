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

const SESSION_TOKEN = window.__SESSION_TOKEN__;
const el = (id) => document.getElementById(id);

async function apiCall(path, body) {
  const resp = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Session-Token': SESSION_TOKEN },
    body: JSON.stringify(body),
  });
  if (!resp.ok) throw new Error(`${path} -> HTTP ${resp.status}`);
  return resp.json();
}

// --- Adapter 1: networking. Same result shape testOneUrl() already expects
// from the browser's fetch() — only the transport changes. ---
async function goHttpProbe(url, method, timeoutMs) {
  const start = performance.now();
  try {
    return await apiCall('/api/probe', { url, method, timeoutMs });
  } catch (err) {
    return {
      ok: false,
      timedOut: false,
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

// The complete parsed list (folders AND bookmarks, carrying id/parentId for
// structural reconstruction) -- feeds export only. The cleaning/scan/
// duplicate UI below never reads this directly; it only ever sees
// `bookmarkEntries` (the bookmark-only subset), same split the browser
// extension's `flatEntries`/`bookmarkEntries` already use.
let importedTree = [];
let bookmarkEntries = [];
let resultsByUrl = {};
let manualVerificationByUrl = {};
let duplicateGroups = [];
let duplicateCountByUrl = new Map();
let uiMode = 'simple'; // never persisted — every load starts Simple, same rule as the browser extension
let simpleDeadOnlyFilter = false;
let simpleDupOnlyFilter = false;
let scanStopRequested = false;
let scanActive = false;

// --- Cleaning workflow state, all in-memory only, never persisted via
// storage.js, reset on every fresh import. Keyed by entry.id (the synthetic
// per-row id assigned at import time), NOT by url — deliberately, since two
// duplicate rows share the same url by definition, and the whole point of
// the duplicate keep-picker is to keep one specific row while excluding the
// other(s) that point at the identical address. Keying by url instead would
// make that structurally impossible (both rows would always agree).
//   - exclusionOverrideById: an explicit per-row user decision
//     ('exclude' | 'keep'), set only by the per-row checkbox. This is
//     authoritative and wins over everything below, in either direction —
//     "explicit keep/exclude decisions remain authoritative".
//   - dupExcludeIds: row ids marked non-kept by the per-group duplicate
//     picker. Never touches rows outside the group it was applied to, and
//     choosing "keep all copies" for a group simply removes that group's
//     ids from this set again (the undo path).
// The "exclude confirmed-dead" checkbox needs no stored set at all — it's
// evaluated live via the existing isExcludedAsBroken() (shared engine,
// already respects manual verification, itself url-keyed since a test
// result is inherently about the url, not any one row) each time
// isExcluded() runs.
let exclusionOverrideById = new Map();
let dupExcludeIds = new Set();
let exclusionsApproved = false;

// Simple Mode's single bulk duplicate toggle, and which groups are exempt
// from it because Advanced Mode's per-group picker already made an explicit
// choice for them (in either direction, including an explicit "keep all").
// An explicit Advanced decision is authoritative and survives the bulk
// toggle being flipped on/off, exactly like exclusionOverrideById already
// is for per-row decisions — this is the same precedence rule applied one
// level up, so switching modes never silently overwrites a deliberate
// per-group choice with the bulk default.
let simpleDupExclude = false;
let explicitDupGroupUrls = new Set();

// Default rule behind Simple Mode's bulk duplicate toggle: keep the first
// entry encountered in each group, exclude the rest. Only touches groups
// without an explicit Advanced-mode decision already recorded.
function applySimpleDuplicateDefault() {
  for (const g of duplicateGroups) {
    if (explicitDupGroupUrls.has(g.url)) continue;
    const [first, ...rest] = g.entries;
    if (simpleDupExclude) {
      dupExcludeIds.delete(first.id);
      for (const e of rest) dupExcludeIds.add(e.id);
    } else {
      for (const e of g.entries) dupExcludeIds.delete(e.id);
    }
  }
}

// How many entries the Simple Mode bulk toggle currently affects — excludes
// groups already decided explicitly in Advanced Mode, so the count shown
// next to the checkbox always matches what ticking it would actually do.
function countSimpleDuplicateCandidates() {
  let n = 0;
  for (const g of duplicateGroups) {
    if (explicitDupGroupUrls.has(g.url)) continue;
    n += g.entries.length - 1;
  }
  return n;
}

// Shared by both modes: how many entries "Exclude confirmed dead links"
// would currently affect, respecting manual verification exactly like
// isExcluded() does.
function countDeadCandidates() {
  let n = 0;
  for (const e of bookmarkEntries) {
    if (linktest.isExcludedAsBroken(resultsByUrl[e.url], manualVerificationByUrl[e.url])) n++;
  }
  return n;
}

function updateCountLabels() {
  el('deadCountLabel').textContent = `(${countDeadCandidates()})`;
  el('dupCountLabel').textContent = `(${countSimpleDuplicateCandidates()})`;
}

function isExcluded(entry) {
  const override = exclusionOverrideById.get(entry.id);
  if (override === 'keep') return false;
  if (override === 'exclude') return true;
  if (el('exportExcludeBroken').checked && linktest.isExcludedAsBroken(resultsByUrl[entry.url], manualVerificationByUrl[entry.url])) return true;
  // Duplicate exclusion is decided entirely per-group by the duplicate
  // keep-picker above (dupExcludeIds) — no separate blanket toggle, so
  // there is exactly one place that decides it, matching the original
  // spec's "user manually picks which copy to keep, per group".
  if (dupExcludeIds.has(entry.id)) return true;
  return false;
}

// Any change to what would be excluded invalidates a prior approval, so
// "Export Cleaned" always reflects an explicit, fresh decision rather than
// a stale checkbox ticked before the exclusions changed underneath it.
function invalidateApproval() {
  exclusionsApproved = false;
  el('approveExclusions').checked = false;
  el('btnExportCleanedHtml').disabled = true;
  el('btnExportCleanedJson').disabled = true;
}

function renderExclusionReview() {
  updateCountLabels();
  const container = el('exclusionReview');
  const excluded = bookmarkEntries.filter((e) => isExcluded(e));
  container.textContent = '';

  // Always-visible, both modes — the three-count summary a user needs to
  // decide whether to approve the cleaned export, independent of whether
  // they ever open the itemized (advanced-only) reason list below it.
  const summary = document.createElement('dl');
  summary.className = 'review-summary';
  for (const [label, value] of [
    ['Original bookmarks', bookmarkEntries.length],
    ['Excluded bookmarks', excluded.length],
    ['Bookmarks to export', bookmarkEntries.length - excluded.length],
  ]) {
    const dt = document.createElement('dt');
    dt.textContent = label;
    const dd = document.createElement('dd');
    dd.textContent = String(value);
    summary.appendChild(dt);
    summary.appendChild(dd);
  }
  container.appendChild(summary);
  if (excluded.length === 0) return;
  const ul = document.createElement('ul');
  ul.className = 'advanced-only';
  for (const e of excluded) {
    const li = document.createElement('li');
    const reasons = [];
    if (exclusionOverrideById.get(e.id) === 'exclude') {
      reasons.push('manually excluded');
    } else {
      if (dupExcludeIds.has(e.id)) reasons.push('duplicate, not kept');
      if (el('exportExcludeBroken').checked && linktest.isExcludedAsBroken(resultsByUrl[e.url], manualVerificationByUrl[e.url])) reasons.push('confirmed dead');
    }
    li.textContent = `${e.title} (${e.url}) — ${reasons.join(', ')}`;
    ul.appendChild(li);
  }
  container.appendChild(ul);
}

function applyMode() {
  document.body.dataset.mode = uiMode;
  el('modeToggle').textContent = uiMode === 'simple' ? 'Switch to Advanced Mode' : 'Switch to Simple Mode';
  renderResultsTable();
  renderDuplicates();
  renderExclusionReview();
}

el('modeToggle').addEventListener('click', () => {
  uiMode = uiMode === 'simple' ? 'advanced' : 'simple';
  applyMode();
});
applyMode();
renderDonationFooter(document.getElementById('donationFooter'));

function recomputeDuplicates() {
  duplicateGroups = findDuplicates(bookmarkEntries);
  duplicateCountByUrl = new Map();
  for (const g of duplicateGroups) duplicateCountByUrl.set(g.url, g.entries.length);
}

// Per-group keep-picker, ported from the browser extension's Duplicates tab
// (dashboard.js) — same radio-per-entry pattern, same shared duplicateGroups
// shape from src/duplicates.js. The extension's version removes the
// non-kept copies from the live chrome.bookmarks tree directly; there is no
// live store here, so "Apply" only ever populates dupExcludeIds (what the
// cleaned export would leave out), never mutates bookmarkEntries itself.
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
    const currentlyExcluded = new Set(group.entries.filter((e) => dupExcludeIds.has(e.id)).map((e) => e.id));

    const liAll = document.createElement('li');
    const radioAll = document.createElement('input');
    radioAll.type = 'radio';
    radioAll.name = radioName;
    radioAll.value = '__keep_all__';
    radioAll.checked = currentlyExcluded.size === 0;
    liAll.appendChild(radioAll);
    liAll.appendChild(document.createTextNode(' Keep all copies (no exclusion)'));
    ul.appendChild(liAll);

    for (const entry of group.entries) {
      const li = document.createElement('li');
      const radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = radioName;
      radio.value = entry.id;
      // Reflects a prior Apply for this exact group: checked iff this is
      // the one entry NOT currently in dupExcludeIds while its siblings are.
      radio.checked = currentlyExcluded.size === group.entries.length - 1 && !currentlyExcluded.has(entry.id);
      li.appendChild(radio);
      const label = document.createElement('span');
      const pathStr = entry.path && entry.path.length ? entry.path.join(' / ') + ' / ' : '';
      label.textContent = ` Keep — ${pathStr}${entry.title}`;
      li.appendChild(label);
      ul.appendChild(li);
    }
    div.appendChild(ul);

    const btn = document.createElement('button');
    btn.textContent = 'Apply';
    btn.addEventListener('click', () => {
      const checked = ul.querySelector('input[type="radio"]:checked');
      if (!checked) {
        el('progress').textContent = 'Pick an option first.';
        return;
      }
      // Always reset this group's dup-exclusion state before reapplying —
      // this is the undo path for "I changed my mind, keep all copies".
      for (const e of group.entries) dupExcludeIds.delete(e.id);
      if (checked.value !== '__keep_all__') {
        const keepId = checked.value;
        for (const e of group.entries) {
          if (e.id !== keepId) dupExcludeIds.add(e.id);
        }
      }
      // An explicit Advanced-mode Apply (even choosing "keep all") takes this
      // group out of Simple Mode's bulk toggle from now on — see
      // explicitDupGroupUrls' definition above.
      explicitDupGroupUrls.add(group.url);
      invalidateApproval();
      renderExclusionReview();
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
    el('importSummary').textContent = `Could not parse file: ${err.message}`;
    return;
  }
  // ids now come straight from the parser (stable for this session, unique
  // across both folders and bookmarks) -- no more local re-numbering, which
  // used to throw away every folder entry and left export with no way to
  // reconstruct the original structure (see CHANGELOG for the defect this
  // replaces).
  importedTree = items;
  bookmarkEntries = items.filter((it) => !it.isFolder && it.url);
  resultsByUrl = await storage.getResultsByUrl();
  manualVerificationByUrl = await storage.getManualVerificationByUrl();
  // A fresh import means a fresh set of entries/ids — stale in-memory
  // exclusion decisions from a previous file would be meaningless here.
  exclusionOverrideById = new Map();
  dupExcludeIds = new Set();
  explicitDupGroupUrls = new Set();
  recomputeDuplicates();
  // Reapplies the Simple Mode bulk toggle (if already checked) against the
  // newly computed groups — mirrors how "Exclude confirmed dead links"
  // already persists its checked state across a new import.
  applySimpleDuplicateDefault();
  el('importSummary').textContent = `Imported ${bookmarkEntries.length} bookmark(s). Your original file was only read, never modified.`;
  el('step-scan').hidden = false;
  el('step-clean').hidden = false;
  el('step-duplicates').hidden = false;
  el('step-export').hidden = false;
  renderCounters();
  renderResultsTable();
  renderDuplicates();
  invalidateApproval();
  renderExclusionReview();
}

function renderCounters() {
  const working = bookmarkEntries.reduce(
    (n, e) => n + ((resultsByUrl[e.url] && resultsByUrl[e.url].classification === 'working') ? 1 : 0), 0);
  const dead = bookmarkEntries.reduce((n, e) => n + (linktest.isConfirmedBroken(resultsByUrl[e.url]) ? 1 : 0), 0);
  const container = el('counters');
  container.textContent = '';
  for (const [label, value] of [
    ['Bookmarks', bookmarkEntries.length],
    ['Working', working],
    ['Dead links', dead],
    ['Duplicate groups', duplicateGroups.length],
  ]) {
    const stat = document.createElement('div');
    stat.className = 'stat';
    const l = document.createElement('div');
    l.className = 'stat-label';
    l.textContent = label;
    const v = document.createElement('div');
    v.className = 'stat-value';
    v.textContent = String(value);
    stat.appendChild(l);
    stat.appendChild(v);
    container.appendChild(stat);
  }
}

function getFilteredEntries() {
  if (uiMode !== 'simple' || (!simpleDeadOnlyFilter && !simpleDupOnlyFilter)) return bookmarkEntries;
  return bookmarkEntries.filter((e) => {
    const matchesDead = simpleDeadOnlyFilter && linktest.isConfirmedBroken(resultsByUrl[e.url]);
    const matchesDup = simpleDupOnlyFilter && (duplicateCountByUrl.get(e.url) || 1) > 1;
    return matchesDead || matchesDup;
  });
}

// Header "select/deselect all visible" checkbox reflects only the
// currently-filtered rows -- never touches a hidden row's selection, and
// its own checked/indeterminate state always matches what's actually
// visible right now (not some stale prior click).
function updateSelectAllVisibleState(visibleEntries) {
  const box = el('selectAllVisible');
  if (visibleEntries.length === 0) {
    box.checked = false;
    box.indeterminate = false;
    return;
  }
  const excludedCount = visibleEntries.filter((e) => isExcluded(e)).length;
  box.checked = excludedCount === visibleEntries.length;
  box.indeterminate = excludedCount > 0 && excludedCount < visibleEntries.length;
}

function renderResultsTable() {
  const tbody = el('resultsBody');
  tbody.textContent = '';
  const visibleEntries = getFilteredEntries();
  updateSelectAllVisibleState(visibleEntries);
  for (const entry of visibleEntries) {
    const result = resultsByUrl[entry.url] || null;
    const dupCount = duplicateCountByUrl.get(entry.url) || 1;
    const tr = document.createElement('tr');
    tr.className = isExcluded(entry) ? 'row-excluded' : '';

    // First column, both modes: the single exclusion checkbox -- same
    // exclusionOverrideById map and isExcluded() precedence Advanced Mode's
    // per-row control always used, just relocated and no longer
    // advanced-only, so there is exactly one selection mechanism, not two.
    const tdExclude = document.createElement('td');
    tdExclude.className = 'col-exclude';
    const excludeCheckbox = document.createElement('input');
    excludeCheckbox.type = 'checkbox';
    excludeCheckbox.checked = isExcluded(entry);
    excludeCheckbox.title = 'Exclude this bookmark from the cleaned export';
    excludeCheckbox.addEventListener('change', () => {
      // An explicit click always wins from here on, in either direction --
      // reversible by clicking it again, and authoritative over the bulk
      // "exclude confirmed-dead" checkbox and the duplicate picker alike
      // (see isExcluded()).
      exclusionOverrideById.set(entry.id, excludeCheckbox.checked ? 'exclude' : 'keep');
      invalidateApproval();
      renderExclusionReview();
      renderResultsTable();
    });
    tdExclude.appendChild(excludeCheckbox);
    tr.appendChild(tdExclude);

    const tdTitle = document.createElement('td');
    tdTitle.className = 'title';
    tdTitle.textContent = entry.title;
    tdTitle.title = entry.title;
    tr.appendChild(tdTitle);

    const tdFolder = document.createElement('td');
    tdFolder.textContent = entry.path && entry.path.length ? entry.path.join(' / ') : '(root)';
    tr.appendChild(tdFolder);

    const tdUrl = document.createElement('td');
    tdUrl.className = 'url';
    tdUrl.textContent = entry.url;
    tdUrl.title = entry.url;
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
      main.textContent = result ? result.classification : 'untested';
      tdStatus.appendChild(main);
      if (result && result.errorMessage) {
        const diag = document.createElement('div');
        diag.className = 'explain';
        diag.textContent = result.timedOut ? `Timed out: ${result.errorMessage}` : result.errorMessage;
        tdStatus.appendChild(diag);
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
    tdManual.className = 'advanced-only';
    const manualRecord = manualVerificationByUrl[entry.url] || null;
    const manualSelect = document.createElement('select');
    for (const [value, label] of [['unverified', 'Unverified'], ['ok', 'OK'], ['broken', 'Broken']]) {
      const opt = document.createElement('option');
      opt.value = value;
      opt.textContent = label;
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

    const tdRetest = document.createElement('td');
    tdRetest.className = 'advanced-only';
    const retestBtn = document.createElement('button');
    retestBtn.textContent = 'Retest';
    retestBtn.addEventListener('click', () => runScan([entry], { forceRetest: true }));
    tdRetest.appendChild(retestBtn);
    tr.appendChild(tdRetest);

    tbody.appendChild(tr);
  }
}

function updateProgress(done, total) {
  el('progress').textContent = total > 0 ? `${done}/${total} tested` : '';
}

async function runScan(entries = bookmarkEntries, { forceRetest = false } = {}) {
  if (scanActive) {
    el('progress').textContent = 'A scan is already in progress.';
    return;
  }
  const uniqueMap = new Map();
  for (const e of entries) if (e.url && !uniqueMap.has(e.url)) uniqueMap.set(e.url, e);
  let toTest = [...uniqueMap.keys()];
  if (!forceRetest) toTest = toTest.filter((u) => !resultsByUrl[u]);
  if (toTest.length === 0) {
    el('progress').textContent = forceRetest
      ? 'Nothing to retest.'
      : 'Nothing to test (everything already has a result -- use Retest to force).';
    return;
  }
  let done = 0;
  const total = toTest.length;
  updateProgress(done, total);
  scanActive = true;
  scanStopRequested = false;
  el('btnStopScan').hidden = false;
  el('btnScan').disabled = true;
  try {
    await linktest.runLinkTests(
      toTest.map((url) => ({ url })),
      {
        onResult: (entry, result) => {
          resultsByUrl[entry.url] = result;
          storage.results.put(result);
          done++;
          updateProgress(done, total);
          renderResultsTable();
          renderCounters();
          renderExclusionReview();
        },
        // Each already-completed result was persisted via storage.results.put
        // above as it arrived, not batched at the end — so stopping mid-scan
        // and re-running later only re-tests whatever didn't finish yet,
        // same interrupted-scan-recovery guarantee the browser extension has.
        shouldStop: () => scanStopRequested,
      }
    );
  } finally {
    scanActive = false;
    scanStopRequested = false;
    el('btnStopScan').hidden = true;
    el('btnScan').disabled = false;
  }
}

el('btnStopScan').addEventListener('click', () => {
  scanStopRequested = true;
});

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

// Literal, unfiltered export — every imported entry (folders and
// bookmarks alike), regardless of any exclusion marked anywhere in the
// cleaning workflow below. Always a new, separate filename; the imported
// file itself is never overwritten.
function exportAllEntries(format) {
  if (format === 'html') {
    downloadFile('bookmarks-export.html', importexport.generateNetscapeHtml(importedTree), 'text/html');
  } else {
    downloadFile('bookmarks-export.json', importexport.generateJsonBackup(importedTree, resultsByUrl), 'application/json');
  }
}

// Requires exclusionsApproved — gated by the "I have reviewed..." checkbox,
// re-required after any exclusion-affecting change (invalidateApproval()).
// Folders are never excluded, never renamed, never reordered -- only the
// bookmark entries the cleaning UI actually marked are filtered out; a
// folder left with zero remaining children still exports (matching "don't
// auto-remove folders"), same rule the browser extension's own
// getExportEntries() already applies (`if (e.isFolder) return true;`).
function exportCleaned(format) {
  if (!exclusionsApproved) return;
  const entries = importedTree.filter((e) => e.isFolder || !isExcluded(e));
  if (format === 'html') {
    downloadFile('bookmarks-cleaned.html', importexport.generateNetscapeHtml(entries), 'text/html');
  } else {
    downloadFile('bookmarks-cleaned.json', importexport.generateJsonBackup(entries, resultsByUrl), 'application/json');
  }
}

// --- Lifecycle: explicit Exit button + heartbeat (covers the user just
// closing the tab/browser without clicking Exit — never rely on tab-close
// alone). ---
el('btnExit').addEventListener('click', async () => {
  try { await apiCall('/api/exit', {}); } catch { /* backend may already be gone */ }
  el('btnExit').textContent = 'Exited — you can close this tab now.';
  el('btnExit').disabled = true;
});

setInterval(() => {
  apiCall('/api/heartbeat', {}).catch(() => { /* backend gone; nothing to do client-side */ });
}, 3000);

el('importFile').addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (file) handleImportFile(file);
});
el('btnScan').addEventListener('click', () => runScan());
el('btnRetestFailed').addEventListener('click', () => {
  const failedStatuses = new Set(['not-found', 'gone', 'other-error', 'connection-failed']);
  const entries = bookmarkEntries.filter((e) => {
    const r = resultsByUrl[e.url];
    return r && failedStatuses.has(r.classification);
  });
  runScan(entries, { forceRetest: true });
});
// "Select/deselect all visible": an explicit per-row decision for every
// currently-visible (filtered) bookmark -- exclude when checking, force-keep
// when unchecking (not merely removing any existing override), so the
// header checkbox's own state always matches what every visible row's
// checkbox shows immediately afterward. Never touches a bookmark hidden by
// the active filter.
el('selectAllVisible').addEventListener('change', (e) => {
  const checked = e.target.checked;
  for (const entry of getFilteredEntries()) {
    exclusionOverrideById.set(entry.id, checked ? 'exclude' : 'keep');
  }
  invalidateApproval();
  renderExclusionReview();
  renderResultsTable();
});

// "Clear Selections": a full reset of every explicit per-row decision,
// visible or not -- distinct from "deselect all visible" above, which
// forces every visible row to an explicit "keep" rather than removing the
// decision entirely. This reverts every bookmark to whatever the automatic
// bulk rules (dead-link/duplicate) alone would decide.
el('btnClearSelections').addEventListener('click', () => {
  exclusionOverrideById = new Map();
  invalidateApproval();
  renderExclusionReview();
  renderResultsTable();
});

el('simpleDeadOnlyFilter').addEventListener('change', (e) => {
  simpleDeadOnlyFilter = e.target.checked;
  renderResultsTable();
});
el('simpleDupOnlyFilter').addEventListener('change', (e) => {
  simpleDupOnlyFilter = e.target.checked;
  renderResultsTable();
});
el('simpleDupExclude').addEventListener('change', (e) => {
  simpleDupExclude = e.target.checked;
  applySimpleDuplicateDefault();
  invalidateApproval();
  renderExclusionReview();
  renderResultsTable();
  renderDuplicates();
});
el('btnExportHtml').addEventListener('click', () => exportAllEntries('html'));
el('btnExportJson').addEventListener('click', () => exportAllEntries('json'));

el('exportExcludeBroken').addEventListener('change', () => {
  invalidateApproval();
  renderExclusionReview();
  renderResultsTable();
});
el('approveExclusions').addEventListener('change', (e) => {
  exclusionsApproved = e.target.checked;
  el('btnExportCleanedHtml').disabled = !exclusionsApproved;
  el('btnExportCleanedJson').disabled = !exclusionsApproved;
});
el('btnExportCleanedHtml').addEventListener('click', () => exportCleaned('html'));
el('btnExportCleanedJson').addEventListener('click', () => exportCleaned('json'));
