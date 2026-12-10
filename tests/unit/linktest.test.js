import { test, assert, assertEqual } from '../harness.js';
import { classify, isExcludedHost, isConfirmedBroken, isExcludedAsBroken, testOneUrl, runLinkTests, sensitiveUrlReason, safeUrlParse, isSafeClickableUrl } from '../../src/linktest.js';

test('isSafeClickableUrl: http/https only, including excluded/private ones (clickability is unrelated to scan-exclusion)', () => {
  assert(isSafeClickableUrl('https://example.com/'));
  assert(isSafeClickableUrl('http://example.com/'));
  assert(isSafeClickableUrl('http://192.168.1.1/'), 'a private address is still safe to click, just not to scan');
  assert(!isSafeClickableUrl('javascript:alert(1)'));
  assert(!isSafeClickableUrl('chrome://settings'));
  assert(!isSafeClickableUrl('ftp://example.com/'));
  assert(!isSafeClickableUrl('not a url'));
});

test('classify: 404/410 are distinct from generic 4xx', () => {
  assertEqual(classify(404, false), 'not-found');
  assertEqual(classify(410, false), 'gone');
  assertEqual(classify(401, false), 'other-error');
  assertEqual(classify(429, false), 'other-error');
  assertEqual(classify(500, false), 'other-error');
});

test('classify: 2xx is working unless redirected, 3xx is redirected', () => {
  assertEqual(classify(200, false), 'working');
  assertEqual(classify(200, true), 'redirected');
  assertEqual(classify(301, false), 'redirected');
});

test('isExcludedHost: private/local ranges and bare hostnames excluded', () => {
  for (const h of ['localhost', '127.0.0.1', '10.0.0.5', '172.16.0.1', '192.168.1.1', '169.254.1.1', 'router', 'nas.local', 'box.internal',
    '100.64.0.1', '100.100.100.1', // RFC 6598 CGNAT / Tailscale-style range
    '[::1]', '[fe80::1]', '[fc00::1]', '[fd12:3456:789a::1]', // IPv6 loopback/link-local/unique-local
    '[::ffff:192.168.1.1]', '[::ffff:7f00:1]']) { // IPv4-mapped IPv6, dotted and hex forms
    assert(isExcludedHost(h), `${h} should be excluded`);
  }
});

test('isExcludedHost: ordinary public hostnames are not excluded', () => {
  for (const h of ['example.com', 'sub.example.org', '93.184.216.34',
    '[2606:4700:4700::1111]']) { // public IPv6 (Cloudflare DNS) -- found misclassified as
    // excluded 2026-12-05 before the bracketed-literal branch existed, since an IPv6
    // address has no dots and was falling into the bare-hostname heuristic.
    assert(!isExcludedHost(h), `${h} should not be excluded`);
  }
});

test('isConfirmedBroken: only true for GET-confirmed 404/410', () => {
  assert(isConfirmedBroken({ classification: 'not-found', method: 'GET' }));
  assert(isConfirmedBroken({ classification: 'gone', method: 'GET' }));
  assert(!isConfirmedBroken({ classification: 'not-found', method: 'HEAD' }));
  assert(!isConfirmedBroken({ classification: 'other-error', method: 'GET' }));
  assert(!isConfirmedBroken(null));
});

test('isExcludedAsBroken: manual "ok" protects a GET-confirmed dead result', () => {
  const dead = { classification: 'not-found', method: 'GET' };
  assert(isExcludedAsBroken(dead, null), 'sanity check: excluded with no manual record');
  assert(!isExcludedAsBroken(dead, { url: 'x', state: 'ok' }), 'manual OK must override automated confirmed-dead');
});

test('isExcludedAsBroken: manual "broken" excludes even when not automated-confirmed', () => {
  const working = { classification: 'working', method: 'HEAD' };
  const untested = null;
  assert(!isExcludedAsBroken(working, null));
  assert(isExcludedAsBroken(working, { url: 'x', state: 'broken' }), 'manual Broken must exclude even an automated-working result');
  assert(isExcludedAsBroken(untested, { url: 'x', state: 'broken' }), 'manual Broken must exclude even an untested (null) result');
});

test('isExcludedAsBroken: "unverified" or missing manual record falls back to isConfirmedBroken unchanged', () => {
  const dead = { classification: 'not-found', method: 'GET' };
  const uncertain = { classification: 'connection-failed', method: 'GET' };
  const untested = null;
  assertEqual(isExcludedAsBroken(dead, { url: 'x', state: 'unverified' }), isConfirmedBroken(dead));
  assertEqual(isExcludedAsBroken(dead, undefined), isConfirmedBroken(dead));
  assert(!isExcludedAsBroken(uncertain, null), 'uncertain/connection-failed must never be excluded without an explicit manual Broken mark');
  assert(!isExcludedAsBroken(untested, null), 'untested (null result) must never be excluded without an explicit manual Broken mark');
});

// --- testOneUrl with a mocked fetch (no network) ---------------------------

function mockFetchSequence(responses) {
  let i = 0;
  const original = window.fetch;
  window.fetch = async (url) => {
    const spec = responses[i++];
    if (!spec) throw new Error('mock fetch invoked more times than the test expected');
    if (spec.throw) {
      const err = new Error(spec.message || 'mock network error');
      err.name = spec.errorName || 'TypeError';
      throw err;
    }
    return { status: spec.status, url: spec.finalUrl || url, redirected: !!spec.redirected, body: { cancel: () => {} } };
  };
  return () => {
    window.fetch = original;
  };
}

test('testOneUrl: HEAD 200 stays on HEAD, classified working', async () => {
  const restore = mockFetchSequence([{ status: 200 }]);
  try {
    const r = await testOneUrl('http://example.com/', { timeoutMs: 1000 });
    assertEqual(r.method, 'HEAD');
    assertEqual(r.classification, 'working');
  } finally {
    restore();
  }
});

test('testOneUrl: HEAD 404 is re-checked with GET before being confirmed', async () => {
  const restore = mockFetchSequence([{ status: 404 }, { status: 404 }]);
  try {
    const r = await testOneUrl('http://example.com/', { timeoutMs: 1000 });
    assertEqual(r.method, 'GET');
    assertEqual(r.classification, 'not-found');
    assert(isConfirmedBroken(r));
  } finally {
    restore();
  }
});

test('testOneUrl: HEAD 404 but GET says 200 -> not treated as broken', () =>
  mockWrap([{ status: 404 }, { status: 200 }], async () => {
    const r = await testOneUrl('http://example.com/', { timeoutMs: 1000 });
    assertEqual(r.classification, 'working');
    assert(!isConfirmedBroken(r));
  }));

test('testOneUrl: HEAD 405 (unsupported method) falls back to GET', () =>
  mockWrap([{ status: 405 }, { status: 200 }], async () => {
    const r = await testOneUrl('http://example.com/', { timeoutMs: 1000 });
    assertEqual(r.method, 'GET');
    assertEqual(r.classification, 'working');
  }));

test('testOneUrl: HEAD network error falls back to GET, which succeeds', () =>
  mockWrap([{ throw: true }, { status: 200 }], async () => {
    const r = await testOneUrl('http://example.com/', { timeoutMs: 1000 });
    assertEqual(r.method, 'GET');
    assertEqual(r.classification, 'working');
  }));

test('testOneUrl: HEAD timeout falls back to GET', () =>
  mockWrap([{ throw: true, errorName: 'AbortError' }, { status: 200 }], async () => {
    const r = await testOneUrl('http://example.com/', { timeoutMs: 1000 });
    assertEqual(r.classification, 'working');
  }));

test('testOneUrl: both HEAD and GET fail -> connection-failed, not confirmed-dead', () =>
  mockWrap([{ throw: true }, { throw: true }], async () => {
    const r = await testOneUrl('http://example.com/', { timeoutMs: 1000 });
    assertEqual(r.classification, 'connection-failed');
    assert(!isConfirmedBroken(r));
  }));

test('testOneUrl: private host is skipped without making any network call', () =>
  mockWrap([], async () => {
    const r = await testOneUrl('http://192.168.1.1/admin', { timeoutMs: 1000 });
    assertEqual(r.classification, 'skipped');
    assertEqual(r.skipReason, 'private-or-internal');
  }));

test('testOneUrl: non-http(s) scheme is skipped without making any network call', () =>
  mockWrap([], async () => {
    const r = await testOneUrl('mailto:someone@example.com', { timeoutMs: 1000 });
    assertEqual(r.classification, 'skipped');
    assertEqual(r.skipReason, 'unsupported-scheme');
  }));

// --- Network-safety remediation: embedded credentials + sensitive-link
// heuristic, both checked before any request is made -----------------------

test('testOneUrl: embedded username/password is skipped without making any network call', () =>
  mockWrap([], async () => {
    const r = await testOneUrl('https://user:secretpass@example.com/path', { timeoutMs: 1000 });
    assertEqual(r.classification, 'skipped');
    assertEqual(r.skipReason, 'embedded-credentials');
  }));

test('testOneUrl: username only (no password) is still treated as embedded credentials', () =>
  mockWrap([], async () => {
    const r = await testOneUrl('https://justauser@example.com/path', { timeoutMs: 1000 });
    assertEqual(r.classification, 'skipped');
    assertEqual(r.skipReason, 'embedded-credentials');
  }));

test('testOneUrl: a recognizable password-reset path is skipped without making any network call', () =>
  mockWrap([], async () => {
    const r = await testOneUrl('https://example.com/account/reset-password?uid=5', { timeoutMs: 1000 });
    assertEqual(r.classification, 'skipped');
    assertEqual(r.skipReason, 'sensitive-url');
    assert(r.skipDetail.includes('reset-password'));
  }));

test('testOneUrl: a one-time-token query parameter is skipped without making any network call', () =>
  mockWrap([], async () => {
    const r = await testOneUrl('https://example.com/login?magic_token=abc123', { timeoutMs: 1000 });
    assertEqual(r.classification, 'skipped');
    assertEqual(r.skipReason, 'sensitive-url');
    assert(r.skipDetail.includes('magic_token'), 'reason should name the parameter, never its value');
    assert(!r.skipDetail.includes('abc123'), 'the actual token VALUE must never appear in the skip reason');
  }));

test('sensitiveUrlReason: an ordinary bookmark with a generic "token" query param is NOT flagged (conservative, avoids common false positives)', () => {
  const parsed = safeUrlParse('https://example.com/share?token=xyz&utm_source=newsletter');
  assertEqual(sensitiveUrlReason(parsed), null);
});

test('sensitiveUrlReason: an ordinary bookmark with no sensitive markers is not flagged', () => {
  const parsed = safeUrlParse('https://example.com/blog/my-article?page=2');
  assertEqual(sensitiveUrlReason(parsed), null);
});

test('testOneUrl: embedded-credentials check takes precedence and still never calls the network even on a private host', () =>
  mockWrap([], async () => {
    const r = await testOneUrl('http://user:pass@192.168.1.1/admin', { timeoutMs: 1000 });
    assertEqual(r.classification, 'skipped');
    // Either skip reason is a correct, safe outcome here (both skip before
    // any request); what matters is that no network call was made at all,
    // which mockWrap([]) already enforces (it throws if fetch is invoked).
    assert(r.skipReason === 'private-or-internal' || r.skipReason === 'embedded-credentials');
  }));

// --- runLinkTests cancellation (regression for a real bug found 2026-12-03
// via CDP-driven UI testing: Stop Scan permanently stuck the UI, because
// pump()'s `if (stopped) return;` guard also blocked the resolve-on-last-
// completion check, so the returned promise never settled once anything
// was still in flight when stop was requested) ------------------------------

test('runLinkTests: stop requested while requests are in flight still resolves once they land', async () => {
  const original = window.fetch;
  window.fetch = async () => {
    await new Promise((r) => setTimeout(r, 20));
    return { status: 200, url: 'http://a.example.com/', redirected: false, body: { cancel: () => {} } };
  };
  try {
    let stopNow = false;
    const results = [];
    const donePromise = runLinkTests(
      [{ url: 'http://a.example.com/' }, { url: 'http://b.example.com/' }],
      { concurrency: 5, perDomainLimit: 5, onResult: (e, r) => results.push(r), shouldStop: () => stopNow }
    );
    stopNow = true; // requested immediately, before the mocked fetches land
    let timedOut = false;
    await Promise.race([
      donePromise,
      new Promise((resolve) => setTimeout(() => { timedOut = true; resolve(); }, 500)),
    ]);
    assert(!timedOut, 'runLinkTests never resolved after a mid-flight stop -- pump() hang regression');
  } finally {
    window.fetch = original;
  }
});

test('runLinkTests: onStart fires once per entry, before onResult, for live "currently checking" UI', async () => {
  const original = window.fetch;
  window.fetch = async () => {
    await new Promise((r) => setTimeout(r, 5));
    return { status: 200, url: 'http://a.example.com/', redirected: false, body: { cancel: () => {} } };
  };
  try {
    const started = [];
    const finished = [];
    await runLinkTests(
      [{ url: 'http://a.example.com/' }, { url: 'http://b.example.com/' }],
      {
        concurrency: 5,
        perDomainLimit: 5,
        onStart: (e) => started.push(e.url),
        onResult: (e) => finished.push(e.url),
      }
    );
    assertEqual(started.sort(), ['http://a.example.com/', 'http://b.example.com/']);
    assertEqual(finished.sort(), ['http://a.example.com/', 'http://b.example.com/']);
  } finally {
    window.fetch = original;
  }
});

test('runLinkTests: stop requested with nothing in flight resolves immediately', async () => {
  const donePromise = runLinkTests([], { shouldStop: () => true });
  let timedOut = false;
  await Promise.race([
    donePromise,
    new Promise((resolve) => setTimeout(() => { timedOut = true; resolve(); }, 200)),
  ]);
  assert(!timedOut, 'runLinkTests should resolve immediately when stop is already true and nothing is active');
});

// Found 2026-12-05: Stop Scan appeared to do nothing when every in-flight
// request was genuinely hung (nothing else re-invoked pump() to notice
// shouldStop() had flipped true, and nothing ever aborted the underlying
// fetch()). Reproduced against a `fetch` mock that only resolves when its
// AbortSignal actually fires -- this would hang for the full 20s timeout
// below without the fix.
test('runLinkTests: a genuinely hung request is actually cancelled (not just stopped-from-scheduling) when stop is requested', async () => {
  const original = window.fetch;
  let sawAbort = false;
  window.fetch = (url, opts) => new Promise((resolve, reject) => {
    if (opts && opts.signal) {
      if (opts.signal.aborted) { sawAbort = true; reject(Object.assign(new Error('aborted'), { name: 'AbortError' })); return; }
      opts.signal.addEventListener('abort', () => {
        sawAbort = true;
        reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
      });
    }
    // Otherwise never resolves -- simulates a genuinely hung server.
  });
  try {
    let stopNow = false;
    setTimeout(() => { stopNow = true; }, 50);
    const t0 = Date.now();
    let timedOut = false;
    await Promise.race([
      runLinkTests([{ url: 'http://a.example.com/' }], { timeoutMs: 20000, shouldStop: () => stopNow }),
      new Promise((resolve) => setTimeout(() => { timedOut = true; resolve(); }, 1000)),
    ]);
    assert(!timedOut, `runLinkTests did not resolve a genuinely hung request within 1s of stop (would hang ~20s without cancellation) -- took >${Date.now() - t0}ms`);
    assert(sawAbort, 'the mocked fetch never received/observed an abort signal -- stop is not actually cancelling the in-flight request');
  } finally {
    window.fetch = original;
  }
});

test('runLinkTests: a result completed before stop is preserved; one still in flight at stop time is discarded, not recorded as a failure', async () => {
  const original = window.fetch;
  window.fetch = (url, opts) => {
    if (url.includes('fast')) {
      return Promise.resolve({ status: 200, url, redirected: false, body: { cancel: () => {} } });
    }
    // Matches real fetch(): an already-aborted signal rejects immediately
    // rather than waiting for a future 'abort' event that already fired
    // (browserFetchProbe's HEAD->GET fallback makes a second, independent
    // fetch() call whose local controller is pre-aborted once the outer
    // stop signal has already fired once).
    if (opts && opts.signal && opts.signal.aborted) {
      return Promise.reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
    }
    return new Promise((resolve, reject) => {
      if (opts && opts.signal) {
        opts.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
      }
    });
  };
  try {
    let stopNow = false;
    setTimeout(() => { stopNow = true; }, 50);
    const results = [];
    let timedOut = false;
    await Promise.race([
      runLinkTests(
        [{ url: 'http://fast.example.com/' }, { url: 'http://hung.example.com/' }],
        { concurrency: 5, perDomainLimit: 5, timeoutMs: 20000, onResult: (e, r) => results.push(e.url), shouldStop: () => stopNow }
      ),
      new Promise((resolve) => setTimeout(() => { timedOut = true; resolve(); }, 1000)),
    ]);
    assert(!timedOut, 'did not resolve promptly after stop');
    assertEqual(results, ['http://fast.example.com/'], 'the already-completed fast result must survive; the cancelled hung one must not appear at all');
  } finally {
    window.fetch = original;
  }
});

async function mockWrap(responses, fn) {
  const restore = mockFetchSequence(responses);
  try {
    await fn();
  } finally {
    restore();
  }
}
