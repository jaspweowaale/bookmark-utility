// Public Suffix List lookup -- the standard algorithm (see
// https://publicsuffix.org/list/) against the real, complete, locally
// bundled dataset in src/data/public-suffix-list.js (see
// src/data/PUBLIC_SUFFIX_LIST_SOURCE.md for source/license/processing).
// No network request of any kind, at build time or runtime.
import { PSL_PLAIN, PSL_WILDCARDS, PSL_EXCEPTIONS } from './data/public-suffix-list.js';

const plainSet = new Set(PSL_PLAIN);
const wildcardSet = new Set(PSL_WILDCARDS);
const exceptionSet = new Set(PSL_EXCEPTIONS);

// Returns the number of labels (counted from the right) that make up the
// hostname's public suffix, per the official algorithm:
//   - Walk candidate suffixes from longest (the whole hostname) to
//     shortest (the last label alone).
//   - An exception match (e.g. "!city.kawasaki.jp") wins immediately: the
//     public suffix is ONE LABEL SHORTER than the exception itself (the
//     exception exists specifically to carve that one label back out of
//     what a wildcard rule would otherwise have claimed).
//   - A plain rule match (e.g. "co.uk") or a wildcard match (e.g. "*.ck"
///    matching "anything.ck") wins at the first (longest) candidate that
//     matches.
//   - If nothing matches by the time only one label is left, the default
//     rule applies: the public suffix is that one label alone.
function publicSuffixLabelCount(labels) {
  for (let i = 0; i < labels.length; i++) {
    const candidate = labels.slice(i).join('.');
    if (exceptionSet.has(candidate)) return labels.length - i - 1;
    if (plainSet.has(candidate)) return labels.length - i;
    const wildcardBase = labels.slice(i + 1).join('.');
    if (wildcardBase && wildcardSet.has(wildcardBase)) return labels.length - i;
  }
  return 1; // default rule: the last label alone
}

// Splits a lowercased, already-validated hostname's labels into
// { extension, registeredDomain, subdomain } using the real PSL. Mirrors
// the shape domains.js's parseDomain() already returns, so it's a drop-in
// replacement for the old hand-maintained MULTI_PART_SUFFIXES logic.
export function splitByPublicSuffix(labels) {
  if (labels.length < 2) {
    const hostname = labels.join('.');
    return { extension: '', registeredDomain: hostname, subdomain: '' };
  }
  const suffixLabelCount = publicSuffixLabelCount(labels);
  // Registered domain = public suffix + one more label to its left, if one
  // exists; if the whole hostname IS the suffix (no room for one more
  // label), fall back to the suffix itself rather than going out of bounds.
  const registeredLabelCount = Math.min(suffixLabelCount + 1, labels.length);
  const registeredDomain = labels.slice(labels.length - registeredLabelCount).join('.');
  const extension = '.' + labels.slice(labels.length - suffixLabelCount).join('.');
  const subdomain = labels.slice(0, labels.length - registeredLabelCount).join('.');
  return { extension, registeredDomain, subdomain };
}
