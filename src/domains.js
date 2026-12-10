// Pure domain/host parsing shared by both distributions and by
// src/analytics.js. Reuses linktest.js's existing safeUrlParse()/
// isExcludedHost() so "what counts as private/local/unsupported" never has
// two competing definitions between the scan engine and analytics -- the
// same network-safety rules apply in both places.
import { safeUrlParse, isExcludedHost } from './linktest.js';

// Known multi-part public suffixes (eTLD second level) this project
// recognizes -- NOT the full Mozilla/IANA Public Suffix List (a vendored
// data file of several thousand entries this project deliberately does not
// embed, per the "lightweight, no new dependencies" design constraint).
// Covers common ccTLD-style suffixes a real bookmark collection is likely
// to contain. Documented, disclosed limitation (same pattern as
// duplicates.js's "exact URL match only"): a multi-part suffix NOT in this
// list falls back to the standard last-two-labels rule, which
// misidentifies its registered-domain boundary.
export const MULTI_PART_SUFFIXES = new Set([
  'co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'net.uk', 'sch.uk', 'me.uk',
  'co.jp', 'ne.jp', 'or.jp', 'ac.jp', 'go.jp',
  'com.au', 'net.au', 'org.au', 'edu.au', 'gov.au', 'id.au',
  'co.nz', 'net.nz', 'org.nz', 'govt.nz', 'ac.nz',
  'co.in', 'net.in', 'org.in', 'firm.in', 'gen.in', 'ind.in', 'res.in',
  'com.vn', 'net.vn', 'org.vn', 'edu.vn', 'gov.vn', 'ac.vn', 'biz.vn', 'info.vn', 'health.vn', 'int.vn', 'name.vn', 'pro.vn',
  'com.sg', 'net.sg', 'org.sg', 'edu.sg', 'gov.sg',
  'com.br', 'net.br', 'org.br', 'gov.br',
  'com.cn', 'net.cn', 'org.cn', 'gov.cn',
  'com.hk', 'net.hk', 'org.hk', 'edu.hk', 'gov.hk',
  'com.tw', 'net.tw', 'org.tw', 'edu.tw', 'gov.tw',
  'com.my', 'net.my', 'org.my', 'edu.my', 'gov.my',
  'com.ph', 'net.ph', 'org.ph', 'edu.ph', 'gov.ph',
  'com.id', 'net.id', 'org.id', 'web.id', 'ac.id', 'go.id',
  'co.th', 'in.th', 'ac.th', 'go.th', 'mi.th',
  'co.za', 'org.za', 'net.za', 'gov.za',
  'com.mx', 'com.ar', 'com.co', 'com.pe', 'com.ec',
  'github.io', // a publicly-registrable sub-platform in practice, commonly bookmarked
]);

// One of: 'normal' (a real public web host, safe to pass to parseDomain()),
// 'ip' (a public IPv4/IPv6 literal), 'localhost', 'private' (RFC1918/
// loopback/link-local/.local etc. -- reuses isExcludedHost(), the exact
// same rule the scan engine itself uses to skip these), or
// 'unsupported-scheme' (not http/https, or unparseable).
export function getUrlKind(url) {
  const parsed = safeUrlParse(url);
  if (!parsed || !/^https?:$/.test(parsed.protocol)) return 'unsupported-scheme';
  const hostname = parsed.hostname.toLowerCase();
  if (hostname === 'localhost' || hostname.endsWith('.localhost')) return 'localhost';
  const isBracketedV6 = hostname.startsWith('[') && hostname.endsWith(']');
  const isV4Literal = /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname);
  if (isBracketedV6 || isV4Literal) return isExcludedHost(hostname) ? 'private' : 'ip';
  if (isExcludedHost(hostname)) return 'private';
  return 'normal';
}

// Only meaningful for 'normal'-kind URLs (see getUrlKind above) -- callers
// route ip/localhost/private/unsupported-scheme into their own buckets
// instead of calling this on them.
export function parseDomain(url) {
  const parsed = safeUrlParse(url);
  const hostname = parsed.hostname.toLowerCase();
  const labels = hostname.split('.').filter(Boolean);
  if (labels.length < 2) {
    return { hostname, extension: '', registeredDomain: hostname, subdomain: '' };
  }
  const lastTwo = labels.slice(-2).join('.');
  const isMultiPart = labels.length >= 3 && MULTI_PART_SUFFIXES.has(lastTwo);
  const registeredLabelCount = isMultiPart ? 3 : 2;
  const registeredDomain = labels.slice(-registeredLabelCount).join('.');
  const extension = '.' + (isMultiPart ? lastTwo : labels[labels.length - 1]);
  const subdomain = labels.slice(0, labels.length - registeredLabelCount).join('.');
  return { hostname, extension, registeredDomain, subdomain };
}
