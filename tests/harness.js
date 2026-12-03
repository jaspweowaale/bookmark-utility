// Dependency-free assertion runner. Loaded in a real Chromium tab (extension
// page), no Node/npm involved. Unit test files import `test`/`assert` from
// here and register tests at module-evaluation time; `report()` then runs
// them one at a time (sequentially — several tests mock shared global state
// like `window.fetch`, which breaks if two tests' mocks are live at once)
// and renders PASS/FAIL to the page + console.

const registeredTests = [];

export function test(name, fn) {
  registeredTests.push({ name, fn });
}

export function assert(cond, msg) {
  if (!cond) throw new Error(msg || 'assertion failed');
}

export function assertEqual(actual, expected, msg) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a !== b) throw new Error(`${msg || 'not equal'}: ${a} !== ${b}`);
}

export async function report(outElementId = 'out') {
  const results = [];
  for (const { name, fn } of registeredTests) {
    try {
      // eslint-disable-next-line no-await-in-loop
      await fn();
      results.push({ name, pass: true });
    } catch (err) {
      results.push({ name, pass: false, error: err && err.message ? err.message : String(err) });
    }
  }
  const passed = results.filter((r) => r.pass).length;
  const total = results.length;

  const out = document.getElementById(outElementId);
  out.textContent = '';
  const summary = document.createElement('div');
  summary.style.fontWeight = 'bold';
  summary.textContent = `${passed}/${total} passed`;
  out.appendChild(summary);

  for (const r of results) {
    const div = document.createElement('div');
    div.style.color = r.pass ? 'green' : 'red';
    div.textContent = `${r.pass ? 'PASS' : 'FAIL'} — ${r.name}${r.error ? ` :: ${r.error}` : ''}`;
    out.appendChild(div);
  }

  console.log(`${passed}/${total} passed`);
  window.__allPassed = passed === total;
  return { passed, total };
}
