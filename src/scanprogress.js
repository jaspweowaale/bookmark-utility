// Pure scan-progress accounting shared by both distributions' UI layers --
// dashboard.js and portable-ui/app.js each own their own DOM, but both call
// these same functions so "what counts as skipped/failed/timed out" can
// never drift between the two, and so the math is independently unit-
// testable without a DOM.

export function createScanProgress(total) {
  return {
    total,
    done: 0,
    ok: 0,
    dead: 0,
    failed: 0,
    timedOut: 0,
    skipped: 0,
    startedAt: Date.now(),
  };
}

// Classifies one completed result into exactly one bucket, mutating
// `progress` in place. Mirrors linktest.js's own classification values but
// groups them the way a progress summary (not a per-row status) needs to
// read: working/redirected together as "ok", not-found/gone as "dead",
// skipped kept separate from a genuine request failure, and a timed-out
// connection failure split out from any other connection failure so a user
// can tell "the server never responded in time" from "something else went
// wrong". Every branch is mutually exclusive, so `done` always equals
// ok+dead+failed+timedOut+skipped.
export function recordScanResult(progress, result) {
  progress.done++;
  if (result.classification === 'skipped') progress.skipped++;
  else if (result.classification === 'not-found' || result.classification === 'gone') progress.dead++;
  else if (result.classification === 'connection-failed' && result.timedOut) progress.timedOut++;
  else if (result.classification === 'connection-failed' || result.classification === 'other-error') progress.failed++;
  else progress.ok++;
}

export function scanPercent(progress) {
  return progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;
}

// Formats elapsed milliseconds as m:ss once a minute has passed, else a
// plain "Ns" -- avoids a misleading "0:03" for a three-second scan.
export function formatElapsed(ms) {
  const totalSec = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return m > 0 ? `${m}:${String(s).padStart(2, '0')}` : `${s}s`;
}
