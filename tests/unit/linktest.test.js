import { test, assert, assertEqual } from '../harness.js';
import { classify, isExcludedHost, isConfirmedBroken, testOneUrl } from '../../src/linktest.js';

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
  for (const h of ['localhost', '127.0.0.1', '10.0.0.5', '172.16.0.1', '192.168.1.1', '169.254.1.1', 'router', 'nas.local', 'box.internal']) {
    assert(isExcludedHost(h), `${h} should be excluded`);
  }
});

test('isExcludedHost: ordinary public hostnames are not excluded', () => {
  for (const h of ['example.com', 'sub.example.org', '93.184.216.34']) {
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

async function mockWrap(responses, fn) {
  const restore = mockFetchSequence(responses);
  try {
    await fn();
  } finally {
    restore();
  }
}
