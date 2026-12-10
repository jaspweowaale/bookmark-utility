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

test('parseDomain: unrecognized multi-part-looking suffix falls back to last-two-labels (documented limitation)', () => {
  // "example.unknown.tld" is NOT in MULTI_PART_SUFFIXES, so this
  // deliberately reads the registered domain as "unknown.tld" -- the
  // documented limitation, not a crash or a guess.
  const d = parseDomain('https://example.unknown.tld/');
  assertEqual(d.registeredDomain, 'unknown.tld');
  assertEqual(d.subdomain, 'example');
});

test('parseDomain: github.io is treated as its own registrable boundary', () => {
  const d = parseDomain('https://someuser.github.io/project');
  assertEqual(d.registeredDomain, 'someuser.github.io');
  assertEqual(d.subdomain, '');
});
