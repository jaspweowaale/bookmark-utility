// Pure mapping from a linktest.js result to Simple-mode-safe, plain-language
// text. Reuses `isConfirmedBroken` as the single source of truth for what
// counts as a dead link rather than re-deciding it here — so a timeout, a
// sign-in wall, a rate limit, or a temporary server error can never be
// labeled "Dead link — confirmed", even if someone changes linktest.js later
// without touching this file.
import { isConfirmedBroken } from './linktest.js';
import { i18n } from './i18n.js';

export function simpleStatus(result) {
  if (!result) return { label: i18n.t('notCheckedYet'), explain: '' };

  if (isConfirmedBroken(result)) {
    return {
      label: i18n.t('deadConfirmed'),
      explain: i18n.t('deadConfirmedExplain'),
    };
  }
  if (result.classification === 'working') {
    return { label: i18n.t('working'), explain: '' };
  }
  if (result.classification === 'redirected') {
    return { label: i18n.t('redirected'), explain: i18n.t('redirectedExplain') };
  }
  if (result.classification === 'skipped') {
    // Reason-specific: a bookmark can be skipped for several unrelated
    // reasons (private/internal address, unsupported scheme, embedded
    // credentials, or a recognizable sensitive-link pattern) -- showing
    // the same "local network address" text for all of them was actively
    // misleading for the other three. Heuristic detection is documented
    // here, in the one place a user actually sees it, not just in a code
    // comment: it cannot identify every sensitive URL, only catch common,
    // recognizable patterns, and may occasionally flag a safe one.
    if (result.skipReason === 'unsupported-scheme') {
      return { label: i18n.t('notChecked'), explain: i18n.t('notCheckedScheme') };
    }
    if (result.skipReason === 'embedded-credentials') {
      return { label: i18n.t('notChecked'), explain: i18n.t('notCheckedCreds') };
    }
    if (result.skipReason === 'sensitive-url') {
      return { label: i18n.t('notChecked'), explain: i18n.t('notCheckedSensitive', { detail: result.skipDetail || i18n.t('patternMatch') }) };
    }
    return { label: i18n.t('notChecked'), explain: i18n.t('notCheckedLocal') };
  }

  // other-error, connection-failed, or (defensively) an unconfirmed
  // not-found/gone — e.g. a timeout, a login wall, a rate limit, or a
  // temporary server problem. None of these are a confirmed dead link.
  return {
    label: i18n.t('couldNotVerify'),
    explain: i18n.t('couldNotVerifyExplain'),
  };
}
