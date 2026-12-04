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

let bookmarkEntries = [];
let resultsByUrl = {};
let manualVerificationByUrl = {};
let duplicateGroups = [];
let duplicateCountByUrl = new Map();
let uiMode = 'simple'; // never persisted — every load starts Simple, same rule as the browser extension
let simpleDeadOnlyFilter = false;
let scanStopRequested = false;
let scanActive = false;

function applyMode() {
  document.body.dataset.mode = uiMode;
  el('modeToggle').textContent = uiMode === 'simple' ? 'Switch to Advanced Mode' : 'Switch to Simple Mode';
  renderResultsTable();
  renderDuplicates();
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

function renderDuplicates() {
  const container = el('duplicatesList');
  if (!container) return;
  container.textContent = '';
  for (const group of duplicateGroups) {
    const div = document.createElement('div');
    const h3 = document.createElement('h3');
    h3.textContent = group.url;
    div.appendChild(h3);
    const ul = document.createElement('ul');
    for (const entry of group.entries) {
      const li = document.createElement('li');
      li.textContent = `${entry.path && entry.path.length ? entry.path.join(' / ') + ' / ' : ''}${entry.title}`;
      ul.appendChild(li);
    }
    div.appendChild(ul);
    container.appendChild(div);
  }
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
  bookmarkEntries = items.filter((it) => it.url).map((it, i) => ({ ...it, id: `local-${i}`, isFolder: false }));
  resultsByUrl = await storage.getResultsByUrl();
  manualVerificationByUrl = await storage.getManualVerificationByUrl();
  recomputeDuplicates();
  el('importSummary').textContent = `Imported ${bookmarkEntries.length} bookmark(s). Your original file was only read, never modified.`;
  el('step-scan').hidden = false;
  el('step-duplicates').hidden = false;
  el('step-export').hidden = false;
  renderCounters();
  renderResultsTable();
  renderDuplicates();
}

function renderCounters() {
  const uniqueUrls = new Set(bookmarkEntries.map((e) => e.url)).size;
  el('counters').textContent = `Bookmarks: ${bookmarkEntries.length}  Unique URLs: ${uniqueUrls}  Duplicate groups: ${duplicateGroups.length}`;
}

function getFilteredEntries() {
  if (uiMode !== 'simple' || !simpleDeadOnlyFilter) return bookmarkEntries;
  return bookmarkEntries.filter((e) => linktest.isConfirmedBroken(resultsByUrl[e.url]));
}

function renderResultsTable() {
  const tbody = el('resultsBody');
  tbody.textContent = '';
  for (const entry of getFilteredEntries()) {
    const result = resultsByUrl[entry.url] || null;
    const dupCount = duplicateCountByUrl.get(entry.url) || 1;
    const tr = document.createElement('tr');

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

function exportCleaned(format) {
  const excludeBroken = el('exportExcludeBroken').checked;
  const excludeDuplicates = el('exportExcludeDuplicates').checked;
  const seenUrls = new Set();
  const entries = bookmarkEntries.filter((e) => {
    if (excludeBroken && linktest.isExcludedAsBroken(resultsByUrl[e.url], manualVerificationByUrl[e.url])) return false;
    if (excludeDuplicates) {
      if (seenUrls.has(e.url)) return false;
      seenUrls.add(e.url);
    }
    return true;
  });
  // Always a new, separate filename — the imported file is never overwritten.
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
el('simpleDeadOnlyFilter').addEventListener('change', (e) => {
  simpleDeadOnlyFilter = e.target.checked;
  renderResultsTable();
});
el('btnExportHtml').addEventListener('click', () => exportCleaned('html'));
el('btnExportJson').addEventListener('click', () => exportCleaned('json'));
