// Pure domain/host parsing shared by both distributions and by
// src/analytics.js. Reuses linktest.js's existing safeUrlParse()/
// isExcludedHost() so "what counts as private/local/unsupported" never has
// two competing definitions between the scan engine and analytics -- the
// same network-safety rules apply in both places.
import { safeUrlParse, isExcludedHost } from './linktest.js';
import { splitByPublicSuffix } from './publicsuffix.js';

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
// instead of calling this on them. Registered-domain/extension/subdomain
// boundaries now come from the real, complete, locally bundled Public
// Suffix List (src/publicsuffix.js) -- see src/data/PUBLIC_SUFFIX_LIST_SOURCE.md
// for source/license/processing. Replaces the old hand-maintained
// ~80-entry MULTI_PART_SUFFIXES subset.
export function parseDomain(url) {
  const parsed = safeUrlParse(url);
  const hostname = parsed.hostname.toLowerCase();
  const labels = hostname.split('.').filter(Boolean);
  return { hostname, ...splitByPublicSuffix(labels) };
}
