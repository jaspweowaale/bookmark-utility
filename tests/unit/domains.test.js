import { test, assert, assertEqual } from '../harness.js';
import { getUrlKind, parseDomain } from '../../src/domains.js';

test('getUrlKind: normal public https/http hosts', () => {
  assertEqual(getUrlKind('https://example.com/'), 'normal');
  assertEqual(getUrlKind('http://sub.example.co.uk/path'), 'normal');
});

test('getUrlKind: IP literals, public vs private', () => {
  assertEqual(getUrlKind('http://8.8.8.8/'), 'ip');
  assertEqual(getUrlKind('http://192.168.1.1/'), 'private');
  assertEqual(getUrlKind('http://10.0.0.5/'), 'private');
  assertEqual(getUrlKind('http://127.0.0.1/'), 'private');
});

test('getUrlKind: localhost, .local, bare hostnames', () => {
  assertEqual(getUrlKind('http://localhost:8080/'), 'localhost');
  assertEqual(getUrlKind('http://myapp.localhost/'), 'localhost');
  assertEqual(getUrlKind('http://nas.local/'), 'private');
  assertEqual(getUrlKind('http://router/'), 'private');
});

test('getUrlKind: unsupported scheme and unparseable URLs', () => {
  assertEqual(getUrlKind('ftp://files.example.com/'), 'unsupported-scheme');
  assertEqual(getUrlKind('chrome://extensions/'), 'unsupported-scheme');
  assertEqual(getUrlKind('not a url'), 'unsupported-scheme');
});

test('parseDomain: simple two-label domain, no subdomain', () => {
  const d = parseDomain('https://example.com/path');
  assertEqual(d.extension, '.com');
  assertEqual(d.registeredDomain, 'example.com');
  assertEqual(d.subdomain, '');
});

test('parseDomain: www subdomain', () => {
  const d = parseDomain('https://www.example.com/');
  assertEqual(d.extension, '.com');
  assertEqual(d.registeredDomain, 'example.com');
  assertEqual(d.subdomain, 'www');
});

test('parseDomain: multi-level subdomain', () => {
  const d = parseDomain('https://a.b.example.com/');
  assertEqual(d.registeredDomain, 'example.com');
  assertEqual(d.subdomain, 'a.b');
});

test('parseDomain: recognized multi-part public suffix (.co.uk)', () => {
  const d = parseDomain('https://www.example.co.uk/');
  assertEqual(d.extension, '.co.uk');
  assertEqual(d.registeredDomain, 'example.co.uk');
  assertEqual(d.subdomain, 'www');
});

test('parseDomain: multi-part suffix with no subdomain', () => {
  const d = parseDomain('https://example.com.vn/');
  assertEqual(d.extension, '.com.vn');
  assertEqual(d.registeredDomain, 'example.com.vn');
  assertEqual(d.subdomain, '');
});

test('parseDomain: unrecognized (fictional) suffix falls back to the default rule -- last label alone', () => {
  // "tld" is not a real TLD, so no PSL rule matches it at any position;
  // the default "*" rule applies (the last label alone is the suffix),
  // same resulting shape the old hand-maintained list's fallback had.
  const d = parseDomain('https://example.unknown.tld/');
  assertEqual(d.registeredDomain, 'unknown.tld');
  assertEqual(d.subdomain, 'example');
});

test('parseDomain: github.io is treated as its own registrable boundary', () => {
  const d = parseDomain('https://someuser.github.io/project');
  assertEqual(d.registeredDomain, 'someuser.github.io');
  assertEqual(d.subdomain, '');
});

test('parseDomain: real PSL coverage beyond the old ~80-entry hand list (e.g. Israel .co.il)', () => {
  const d = parseDomain('https://example.co.il/');
  assertEqual(d.extension, '.co.il');
  assertEqual(d.registeredDomain, 'example.co.il');
});

test('parseDomain: PSL wildcard rule (*.ck) -- the whole two-label host is itself the suffix', () => {
  // Kiribati's .ck: any single label + ".ck" is a public suffix by itself
  // (no hand-maintained flat list could express this), so "foo.ck" has NO
  // registrable owner label of its own -- a real one would need a third
  // label, e.g. "mysite.foo.ck".
  const d = parseDomain('https://foo.ck/');
  assertEqual(d.extension, '.foo.ck');
  assertEqual(d.registeredDomain, 'foo.ck');
});

test('parseDomain: PSL exception rule (!www.ck) carves one label back out of a wildcard', () => {
  // Without the exception, "*.ck" would swallow "www.ck" whole (like
  // "foo.ck" above); the exception specifically makes "www.ck" registrable
  // under plain ".ck" instead.
  const d = parseDomain('https://www.ck/');
  assertEqual(d.extension, '.ck');
  assertEqual(d.registeredDomain, 'www.ck');
});

test('parseDomain: PSL exception rule (!city.kawasaki.jp) makes a normally-wildcarded name registrable', () => {
  const d = parseDomain('https://city.kawasaki.jp/');
  assertEqual(d.extension, '.kawasaki.jp');
  assertEqual(d.registeredDomain, 'city.kawasaki.jp');
  assertEqual(d.subdomain, '');
});
