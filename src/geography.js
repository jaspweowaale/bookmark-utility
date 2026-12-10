// Pure, local-only domain-country association. Reuses src/domains.js's
// getUrlKind()/parseDomain() -- the same "what's a real domain" logic the
// rest of Stage 3/4 analytics already uses, so geography can never
// disagree with the domain-extension/registered-domain charts about which
// bookmarks are normal web hosts.
//
// IMPORTANT, disclosed limitation (surfaced in the UI, not just here): a
// country-code top-level domain (ccTLD) is evidence of DOMAIN REGISTRATION
// association only -- NOT a verified business location, server location,
// or hosting location. A .vn domain is not proof the business is
// Vietnamese; a .com domain gives no geographical evidence at all. This
// module only ever asserts "this domain's TLD is registered under this
// country's ccTLD", nothing stronger.
import { getUrlKind, parseDomain } from './domains.js';
import { groupBy } from './groups.js';

// ccTLD -> {code, name}. Deliberately small and hand-written (ISO 3166-1
// country codes/names are facts, not a copyrightable dataset) -- NOT a
// geolocation database, NOT the source of the interactive map's
// boundary geometry (that is a separate, larger asset this stage does not
// bundle without a licensing decision -- see STAGE4_SPEC.md /
// CHANGELOG.md's Stage 4 entry). Covers commonly-bookmarked ccTLDs; a
// ccTLD not listed here falls back to 'unknown' rather than guessing.
export const COUNTRY_TLDS = {
  vn: { code: 'VN', name: 'Vietnam' }, us: { code: 'US', name: 'United States' },
  uk: { code: 'GB', name: 'United Kingdom' }, gb: { code: 'GB', name: 'United Kingdom' },
  jp: { code: 'JP', name: 'Japan' }, cn: { code: 'CN', name: 'China' },
  kr: { code: 'KR', name: 'South Korea' }, de: { code: 'DE', name: 'Germany' },
  fr: { code: 'FR', name: 'France' }, es: { code: 'ES', name: 'Spain' },
  it: { code: 'IT', name: 'Italy' }, nl: { code: 'NL', name: 'Netherlands' },
  se: { code: 'SE', name: 'Sweden' }, no: { code: 'NO', name: 'Norway' },
  dk: { code: 'DK', name: 'Denmark' }, fi: { code: 'FI', name: 'Finland' },
  pl: { code: 'PL', name: 'Poland' }, pt: { code: 'PT', name: 'Portugal' },
  ru: { code: 'RU', name: 'Russia' }, ua: { code: 'UA', name: 'Ukraine' },
  ca: { code: 'CA', name: 'Canada' }, mx: { code: 'MX', name: 'Mexico' },
  br: { code: 'BR', name: 'Brazil' }, ar: { code: 'AR', name: 'Argentina' },
  cl: { code: 'CL', name: 'Chile' }, co: { code: 'CO', name: 'Colombia' },
  au: { code: 'AU', name: 'Australia' }, nz: { code: 'NZ', name: 'New Zealand' },
  in: { code: 'IN', name: 'India' }, pk: { code: 'PK', name: 'Pakistan' },
  bd: { code: 'BD', name: 'Bangladesh' }, id: { code: 'ID', name: 'Indonesia' },
  my: { code: 'MY', name: 'Malaysia' }, sg: { code: 'SG', name: 'Singapore' },
  th: { code: 'TH', name: 'Thailand' }, ph: { code: 'PH', name: 'Philippines' },
  kh: { code: 'KH', name: 'Cambodia' }, la: { code: 'LA', name: 'Laos' },
  mm: { code: 'MM', name: 'Myanmar' }, tw: { code: 'TW', name: 'Taiwan' },
  hk: { code: 'HK', name: 'Hong Kong' }, ae: { code: 'AE', name: 'United Arab Emirates' },
  sa: { code: 'SA', name: 'Saudi Arabia' }, il: { code: 'IL', name: 'Israel' },
  tr: { code: 'TR', name: 'Turkey' }, eg: { code: 'EG', name: 'Egypt' },
  za: { code: 'ZA', name: 'South Africa' }, ng: { code: 'NG', name: 'Nigeria' },
  ke: { code: 'KE', name: 'Kenya' }, ch: { code: 'CH', name: 'Switzerland' },
  at: { code: 'AT', name: 'Austria' }, be: { code: 'BE', name: 'Belgium' },
  ie: { code: 'IE', name: 'Ireland' }, gr: { code: 'GR', name: 'Greece' },
  cz: { code: 'CZ', name: 'Czech Republic' }, ro: { code: 'RO', name: 'Romania' },
  hu: { code: 'HU', name: 'Hungary' },
};

// ccTLDs that are technically a country's assignment but are overwhelmingly
// used as generic/brand domains in practice -- excluded from automatic
// country assignment per the spec's "generic domains must remain
// geographically unassigned unless other reliable evidence exists".
// Deliberately conservative (errs toward "unknown" over a misleading
// country guess): .io (British Indian Ocean Territory, ubiquitous as a
// generic tech-brand TLD), .tv (Tuvalu, "television" branding), .me
// (Montenegro, generic personal-site branding), .co (Colombia, generic
// "company" branding), .ai (Anguilla, AI-industry branding), .fm
// (Federated States of Micronesia, "radio/fm" branding), .cc (Cocos
// Islands, generic), .ws (Samoa, "website" branding), .to (Tonga, URL-
// shortener branding), .gg (Guernsey, gaming-industry branding), .sh
// (Saint Helena, URL-shortener branding), .nu (Niue, generic in some
// European markets).
const GENERIC_USE_CCTLDS = new Set(['io', 'tv', 'me', 'co', 'ai', 'fm', 'cc', 'ws', 'to', 'gg', 'sh', 'nu']);

// Returns {code, name} for a bookmark's URL, or null if unassigned (no
// recognized/reliable ccTLD evidence -- generic domains, unlisted ccTLDs,
// and non-normal URL kinds -- see src/domains.js's getUrlKind -- all
// return null here, grouped under geography.js's own 'unknown' bucket by
// the caller).
export function countryForUrl(url) {
  if (getUrlKind(url) !== 'normal') return null;
  const { extension } = parseDomain(url);
  if (!extension) return null;
  const labels = extension.replace(/^\./, '').split('.');
  const tld = labels[labels.length - 1];
  if (GENERIC_USE_CCTLDS.has(tld)) return null;
  return COUNTRY_TLDS[tld] || null;
}

// One group per recognized country (key = ISO alpha-2 code), plus a single
// 'unknown' bucket for every bookmark with no reliable country evidence
// (generic domains, unrecognized/generic-use ccTLDs, IPs/localhost/
// private/unsupported-scheme). label carries the full country name for
// known ones; the UI resolves 'unknown' to a translated label itself (same
// flat-lookup pattern as every other analytics bucket key in this project).
export function geographyDistribution(bookmarkEntries) {
  return groupBy(
    bookmarkEntries,
    (e) => {
      const country = countryForUrl(e.url);
      return country ? country.code : 'unknown';
    },
    (key, list) => {
      if (key === 'unknown') return 'unknown';
      const country = countryForUrl(list[0].url);
      return country ? country.name : key;
    }
  );
}

