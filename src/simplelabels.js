// Pure mapping from a linktest.js result to Simple-mode-safe, plain-language
// text. Reuses `isConfirmedBroken` as the single source of truth for what
// counts as a dead link rather than re-deciding it here — so a timeout, a
// sign-in wall, a rate limit, or a temporary server error can never be
// labeled "Dead link — confirmed", even if someone changes linktest.js later
// without touching this file.
import { isConfirmedBroken } from './linktest.js';

export function simpleStatus(result) {
  if (!result) return { label: 'Not checked yet', explain: '' };

  if (isConfirmedBroken(result)) {
    return {
      label: 'Dead link — confirmed',
      explain: 'Checked twice, including a full page load, before being marked dead.',
    };
  }
  if (result.classification === 'working') {
    return { label: 'Working', explain: '' };
  }
  if (result.classification === 'redirected') {
    return { label: 'Redirected', explain: 'This link forwards to a different address, but it works.' };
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
      return { label: 'Not checked', explain: "This isn't a web address (http/https), so it was skipped automatically." };
    }
    if (result.skipReason === 'embedded-credentials') {
      return { label: 'Not checked', explain: 'This link has a username/password built into it, so it was skipped automatically to avoid sending them.' };
    }
    if (result.skipReason === 'sensitive-url') {
      return { label: 'Not checked', explain: `This looks like a password-reset, login, or one-time link (${result.skipDetail || 'pattern match'}), so it was skipped automatically.` };
    }
    return { label: 'Not checked', explain: 'This points to a local network address, so it was skipped automatically.' };
  }

  // other-error, connection-failed, or (defensively) an unconfirmed
  // not-found/gone — e.g. a timeout, a login wall, a rate limit, or a
  // temporary server problem. None of these are a confirmed dead link.
  return {
    label: 'Could not verify',
    explain: 'Could not confirm either way — this can happen with a timeout, a sign-in requirement, a rate limit, or a temporary server problem.',
  };
}
