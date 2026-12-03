import { testOneUrl, isConfirmedBroken } from '../src/linktest.js';

function buildCases(baseUrl) {
  return [
    { name: '200 OK -> working, resolved via HEAD', url: `${baseUrl}/status/200`, check: (r) => r.classification === 'working' && r.method === 'HEAD' },
    { name: '301 redirect -> redirected', url: `${baseUrl}/status/301`, check: (r) => r.classification === 'redirected' },
    { name: '401 -> other-error, never confirmed-broken', url: `${baseUrl}/status/401`, check: (r) => r.classification === 'other-error' && !isConfirmedBroken(r) },
    { name: '403 -> other-error, never confirmed-broken', url: `${baseUrl}/status/403`, check: (r) => r.classification === 'other-error' && !isConfirmedBroken(r) },
    { name: '404 -> not-found, confirmed via GET', url: `${baseUrl}/status/404`, check: (r) => r.classification === 'not-found' && r.method === 'GET' && isConfirmedBroken(r) },
    { name: '410 -> gone, confirmed via GET', url: `${baseUrl}/status/410`, check: (r) => r.classification === 'gone' && r.method === 'GET' && isConfirmedBroken(r) },
    { name: '429 (rate limited) -> other-error, never confirmed-broken', url: `${baseUrl}/status/429`, check: (r) => r.classification === 'other-error' && !isConfirmedBroken(r) },
    { name: '500 -> other-error, never confirmed-broken', url: `${baseUrl}/status/500`, check: (r) => r.classification === 'other-error' && !isConfirmedBroken(r) },
    { name: '503 -> other-error, never confirmed-broken', url: `${baseUrl}/status/503`, check: (r) => r.classification === 'other-error' && !isConfirmedBroken(r) },
    { name: 'HEAD unsupported (405) falls back to GET', url: `${baseUrl}/head-unsupported`, check: (r) => r.method === 'GET' && r.classification === 'working' },
    { name: 'redirect loop -> connection-failed', url: `${baseUrl}/redirect-loop`, check: (r) => r.classification === 'connection-failed' },
    { name: 'slow endpoint beyond timeout -> connection-failed, timedOut', url: `${baseUrl}/slow/3000`, timeoutMs: 500, check: (r) => r.classification === 'connection-failed' && r.timedOut },
  ];
}

function ensureHostPermission() {
  return new Promise((resolve) => {
    chrome.permissions.contains({ origins: ['http://*/*', 'https://*/*'] }, (has) => {
      if (has) return resolve(true);
      chrome.permissions.request({ origins: ['http://*/*', 'https://*/*'] }, (granted) => resolve(granted));
    });
  });
}

async function run() {
  const baseUrl = document.getElementById('baseUrl').value.replace(/\/$/, '');
  const out = document.getElementById('out');
  out.textContent = 'running...';

  const granted = await ensureHostPermission();
  if (!granted) {
    out.textContent = 'Host permission not granted — cannot run.';
    return;
  }

  const cases = buildCases(baseUrl);
  const rows = [];
  for (const c of cases) {
    try {
      const r = await testOneUrl(c.url, { timeoutMs: c.timeoutMs || 5000 });
      rows.push({ name: c.name, pass: !!c.check(r), detail: JSON.stringify(r) });
    } catch (err) {
      rows.push({ name: c.name, pass: false, detail: String(err) });
    }
  }

  out.textContent = '';
  const passed = rows.filter((r) => r.pass).length;
  const summary = document.createElement('div');
  summary.style.fontWeight = 'bold';
  summary.textContent = `${passed}/${rows.length} passed`;
  out.appendChild(summary);
  for (const r of rows) {
    const div = document.createElement('div');
    div.style.color = r.pass ? 'green' : 'red';
    div.textContent = `${r.pass ? 'PASS' : 'FAIL'} — ${r.name}${r.pass ? '' : ` :: ${r.detail}`}`;
    out.appendChild(div);
  }
}

document.getElementById('run').addEventListener('click', run);
