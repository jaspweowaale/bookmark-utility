// Deterministic, local-only website activity classification. No network
// requests, no AI service, no content fetching -- classification reads
// only the bookmark's own already-known title/URL/domain, exactly like
// every other pure src/*.js module in this project. Conservative by
// design: absent a recognizable signal, a bookmark is 'unclassified'
// rather than guessed -- per the Stage 4 spec's "do not invent
// classifications when evidence is insufficient".
import { getUrlKind, parseDomain } from './domains.js';
import { groupBy } from './groups.js';

export const CATEGORY_KEYS = [
  'technology', 'news', 'shopping', 'education', 'entertainment', 'finance',
  'travel', 'sports', 'government', 'socialMedia', 'business',
];
export const UNCLASSIFIED = 'unclassified';

// Domain-substring signals, checked against the bookmark's registered
// domain (e.g. "github.com", not the full URL) -- the strongest, least
// ambiguous signal available without fetching page content. Each domain
// listed under exactly one category (its primary, most obvious use) to
// avoid an arbitrary tie-break between two equally-plausible categories.
const DOMAIN_KEYWORDS = {
  technology: ['github.com', 'gitlab.com', 'stackoverflow.com', 'npmjs.com', 'developer.mozilla.org', 'techcrunch.com', 'theverge.com', 'arstechnica.com', 'docker.com', 'kubernetes.io'],
  news: ['bbc.com', 'bbc.co.uk', 'cnn.com', 'nytimes.com', 'reuters.com', 'theguardian.com', 'apnews.com', 'npr.org'],
  shopping: ['amazon.com', 'ebay.com', 'etsy.com', 'alibaba.com', 'shopee.', 'walmart.com', 'aliexpress.com'],
  education: ['coursera.org', 'udemy.com', 'khanacademy.org', 'wikipedia.org', 'edx.org', 'duolingo.com'],
  entertainment: ['youtube.com', 'netflix.com', 'spotify.com', 'twitch.tv', 'imdb.com', 'disneyplus.com'],
  finance: ['paypal.com', 'stripe.com', 'coinbase.com', 'binance.com', 'wise.com', 'bankofamerica.com'],
  travel: ['booking.com', 'airbnb.com', 'tripadvisor.com', 'expedia.com', 'skyscanner.net', 'agoda.com'],
  sports: ['espn.com', 'nba.com', 'fifa.com', 'uefa.com', 'olympics.com'],
  government: ['usa.gov', 'gov.uk', 'europa.eu'],
  socialMedia: ['facebook.com', 'twitter.com', 'x.com', 'instagram.com', 'linkedin.com', 'reddit.com', 'tiktok.com', 'pinterest.com'],
  business: ['bloomberg.com', 'forbes.com', 'businessinsider.com', 'wsj.com'],
};

// Secondary, weaker signal: whole-word matches in the bookmark's own
// title -- only consulted when the domain gave no match. Short,
// conservative lists; a title containing none of these words stays
// 'unclassified' rather than being forced into a category.
const TITLE_KEYWORDS = {
  news: ['news', 'headline', 'breaking'],
  shopping: ['shop', 'store', 'buy', 'price', 'deal', 'discount'],
  education: ['course', 'tutorial', 'lesson', 'university', 'learn'],
  entertainment: ['movie', 'show', 'episode', 'game', 'music', 'stream'],
  finance: ['bank', 'invest', 'stock', 'loan', 'tax'],
  travel: ['flight', 'hotel', 'travel', 'vacation', 'itinerary'],
  sports: ['match', 'league', 'tournament', 'sport'],
  government: ['government', 'ministry', 'embassy', 'parliament'],
  business: ['startup', 'enterprise', 'b2b'],
};

// 'extension' (any gTLD/ccTLD ending in .gov/.edu) is a reliable signal
// independent of specific domain-name matches above.
function classifyByTldSuffix(registeredDomain) {
  if (/\.gov(\.[a-z]{2})?$/.test(registeredDomain)) return 'government';
  if (/\.edu(\.[a-z]{2})?$/.test(registeredDomain)) return 'education';
  return null;
}

// Automatic classification only -- see effectiveCategory() below for the
// manual-override-takes-precedence resolution the rest of the app uses.
export function classifyBookmark(entry) {
  if (getUrlKind(entry.url) !== 'normal') return UNCLASSIFIED;
  const { registeredDomain } = parseDomain(entry.url);

  const tldMatch = classifyByTldSuffix(registeredDomain);
  if (tldMatch) return tldMatch;

  for (const cat of CATEGORY_KEYS) {
    if ((DOMAIN_KEYWORDS[cat] || []).some((kw) => registeredDomain.includes(kw))) return cat;
  }

  const title = (entry.title || '').toLowerCase();
  if (title) {
    for (const cat of CATEGORY_KEYS) {
      const words = TITLE_KEYWORDS[cat] || [];
      if (words.some((kw) => new RegExp(`\\b${kw}\\b`).test(title))) return cat;
    }
  }
  return UNCLASSIFIED;
}

// assignmentsById: { [bookmarkId]: { id, category, assignedAt } } -- a
// manual assignment (any non-empty category string, including a
// user-defined one never in CATEGORY_KEYS) always wins over the automatic
// classifier, per the spec's "manual assignments take precedence".
export function effectiveCategory(entry, assignmentsById = {}) {
  const manual = assignmentsById[entry.id];
  if (manual && manual.category) return manual.category;
  return classifyBookmark(entry);
}

export function categoryDistribution(bookmarkEntries, assignmentsById = {}) {
  return groupBy(bookmarkEntries, (e) => effectiveCategory(e, assignmentsById));
}

// Every category currently selectable in a UI dropdown: the fixed
// built-ins, 'unclassified', plus any user-defined category name already
// in use by at least one manual assignment (so a custom category someone
// typed once becomes reusable from then on without retyping it).
export function allCategoryOptions(assignmentsById = {}) {
  const custom = new Set();
  for (const rec of Object.values(assignmentsById)) {
    if (rec && rec.category && !CATEGORY_KEYS.includes(rec.category) && rec.category !== UNCLASSIFIED) {
      custom.add(rec.category);
    }
  }
  return [...CATEGORY_KEYS, UNCLASSIFIED, ...[...custom].sort()];
}
