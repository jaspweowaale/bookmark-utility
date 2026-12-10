// Link testing engine. Pure w.r.t. bookmarks: this module only ever produces
// test-result objects. It never calls a bookmark-mutating API — flagging and
// removal are separate, explicitly user-triggered actions in dashboard.js.

export function safeUrlParse(url) {
  try {
    return new URL(url);
  } catch {
    return null;
  }
}

// Heuristic only: checks the literal hostname/IP written in the URL. A public
// hostname that *resolves* to a private address, or a redirect that lands on
// one, cannot be detected this way without DNS visibility the browser doesn't
// expose to extensions (confirmed: fetch()'s redirect:'manual' mode never
// exposes a redirect's Location to script, in any context, by design --
// this is not a gap specific to this project). Document this limitation
// wherever results are shown.
export function isExcludedHost(hostname) {
  const h = (hostname || '').toLowerCase();
  if (!h) return true;
  if (h === 'localhost' || h.endsWith('.localhost')) return true;

  // Bracketed IPv6 literal -- URL.hostname includes the brackets (unlike
  // IPv4, which is always returned bare). Handled as its own branch so it
  // can never fall into the bare-hostname heuristic below: an IPv6
  // literal has no dots, so without this branch EVERY IPv6 address --
  // public or private -- was being misclassified as an internal bare
  // hostname (a real false-positive found 2026-12-05, not theoretical:
  // it would have refused to scan a legitimate public IPv6-only
  // bookmark). The checks below mirror net.IP's IsLoopback/
  // IsLinkLocalUnicast/IsPrivate used on the portable utility's Go side.
  if (h.startsWith('[') && h.endsWith(']')) {
    const addr = h.slice(1, -1);
    if (addr === '::1') return true; // loopback
    const firstGroup = addr.split(':')[0];
    if (firstGroup === 'fe80') return true; // link-local fe80::/10
    if (/^f[cd][0-9a-f]{0,2}$/.test(firstGroup)) return true; // unique local fc00::/7
    // IPv4-mapped, either the dotted form (::ffff:a.b.c.d) or the fully
    // hex-canonicalised form URL parsing actually produces
    // (::ffff:HHHH:HHHH) -- extract the embedded IPv4 and re-check it.
    const v4Dotted = addr.match(/::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/i);
    if (v4Dotted) return isExcludedHost(v4Dotted[1]);
    const v4Hex = addr.match(/::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i);
    if (v4Hex) {
      const hi = parseInt(v4Hex[1], 16);
      const lo = parseInt(v4Hex[2], 16);
      return isExcludedHost(`${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`);
    }
    return false; // a real public IPv6 address
  }

  if (h.endsWith('.local') || h.endsWith('.internal') || h.endsWith('.lan') || h.endsWith('.home')) return true;
  if (!h.includes('.')) return true; // bare hostnames ("router", "nas") are almost always internal
  const m = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (a === 10) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 169 && b === 254) return true;
    if (a === 127) return true;
    // 100.64.0.0/10 -- RFC 6598 carrier-grade NAT space, also what
    // Tailscale/similar overlay networks commonly assign (found
    // 2026-12-05: neither this nor the Go side covered it, even though
    // this project's own infrastructure uses a Tailscale address in
    // exactly this range).
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  return false;
}

// Single source of truth for "safe to render as a clickable link" -- used
// by both distributions' results-table rendering. Deliberately permissive
// about WHERE the link points (private/skipped addresses are still safe
// for a user to open in their own browser themselves -- this is about
// scheme safety for a clickable <a href>, not about scan-exclusion, which
// is a separate, unrelated decision made by isExcludedHost above).
export function isSafeClickableUrl(url) {
  const parsed = safeUrlParse(url);
  return !!parsed && /^https?:$/.test(parsed.protocol);
}

export function classify(httpStatus, redirected) {
  if (httpStatus === 404) return 'not-found';
  if (httpStatus === 410) return 'gone';
  if (httpStatus >= 200 && httpStatus < 300) return redirected ? 'redirected' : 'working';
  if (httpStatus >= 300 && httpStatus < 400) return 'redirected';
  if (httpStatus >= 400) return 'other-error';
  return 'other-error';
}

// Default probe: the browser's own fetch(), subject to the browser's CORS
// enforcement (fine in an extension with host permissions, which is exempt
// from per-target CORS — not fine for a plain page, see setHttpProbe below).
// `stopSignal` (optional) is the one shared AbortSignal runLinkTests creates
// per run -- aborting it here, in addition to the per-request timeout, is
// what lets a Stop click actually cancel an in-flight request instead of
// only stopping new ones from being scheduled (found 2026-12-05: pump()
// previously only re-checked shouldStop() between dispatches, so an
// already-in-flight request ran to its own full timeout regardless of
// Stop being clicked).
async function browserFetchProbe(url, method, timeoutMs, stopSignal) {
  const start = (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onStop = () => controller.abort();
  if (stopSignal) {
    if (stopSignal.aborted) controller.abort();
    else stopSignal.addEventListener('abort', onStop);
  }
  try {
    const resp = await fetch(url, {
      method,
      redirect: 'follow',
      credentials: 'omit',
      cache: 'no-store',
      signal: controller.signal,
    });
    if (resp.body) {
      try { resp.body.cancel(); } catch { /* best-effort: avoid downloading the body */ }
    }
    const elapsed = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - start);
    return { ok: true, status: resp.status, finalUrl: resp.url || url, redirected: resp.redirected, responseTimeMs: elapsed };
  } catch (err) {
    const elapsed = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - start);
    return {
      ok: false,
      timedOut: err && err.name === 'AbortError',
      stoppedByUser: !!stopSignal && stopSignal.aborted,
      message: err && err.message ? err.message : String(err),
      responseTimeMs: elapsed,
    };
  } finally {
    clearTimeout(timer);
    if (stopSignal) stopSignal.removeEventListener('abort', onStop);
  }
}

// Narrow adapter point: the ONLY thing that differs between the browser
// extension and the portable utility is how one HTTP probe is actually
// performed — every rule about what to DO with the result (HEAD->GET
// fallback, GET-confirmation of 404/410, classify(), isConfirmedBroken())
// stays in this one file, unchanged, for both. The portable build calls
// setHttpProbe() once at startup with a function that relays to the local
// native backend's unrestricted networking instead of the browser's
// CORS-limited fetch(); it must resolve to this exact same result shape.
let httpProbe = browserFetchProbe;

export function setHttpProbe(fn) {
  httpProbe = fn;
}

async function fetchOnce(url, method, timeoutMs, stopSignal) {
  return httpProbe(url, method, timeoutMs, stopSignal);
}

// Conservative on purpose: path keywords are the strong signal; query-
// parameter NAMES (never values -- the secret always lives in the value,
// which this never reads or logs) are a narrower secondary signal,
// restricted to names strongly associated with single-use tokens
// specifically, not an ambiguous bare "token" that ordinary tracking/
// pagination links also commonly use. This is a heuristic and is
// documented as such wherever it's surfaced to the user (simplelabels.js)
// -- it cannot identify every sensitive URL, only catch common,
// recognizable patterns, and prefers under-matching (letting a URL
// through to a real scan) over inventing false confidence either way.
const SENSITIVE_PATH_KEYWORDS = [
  'reset-password', 'reset_password', 'resetpassword',
  'forgot-password', 'forgot_password', 'forgotpassword',
  'password-reset', 'password_reset',
  'magic-link', 'magic_link', 'magiclogin', 'magic-login',
  'passwordless-login', 'passwordless_login', 'passwordless',
  'confirm-email', 'confirm_email', 'verify-email', 'verify_email', 'email-verification',
  'unlock-account', 'unlock_account',
  'one-time-login', 'one_time_login', 'otp-login', 'otp_login',
];

const SENSITIVE_QUERY_KEYS = [
  'reset_token', 'resettoken', 'reset-token',
  'magic_token', 'magictoken',
  'confirm_token', 'confirmtoken', 'verification_token', 'verificationtoken',
  'otp', 'one_time_token', 'onetimetoken',
  'signin_token', 'signintoken', 'login_token', 'logintoken',
];

// Returns a short, human-readable reason (the matched path keyword or
// query parameter NAME only -- never a value) if the url looks like a
// password-reset/magic-login/email-verification/single-use link, else
// null.
export function sensitiveUrlReason(parsed) {
  const path = parsed.pathname.toLowerCase();
  for (const kw of SENSITIVE_PATH_KEYWORDS) {
    if (path.includes(kw)) return `path contains "${kw}"`;
  }
  for (const key of parsed.searchParams.keys()) {
    const k = key.toLowerCase();
    if (SENSITIVE_QUERY_KEYS.includes(k)) return `query parameter "${key}" present`;
  }
  return null;
}

export async function testOneUrl(url, { timeoutMs = 10000, stopSignal } = {}) {
  const timestamp = new Date().toISOString();
  const parsed = safeUrlParse(url);
  if (!parsed || !/^https?:$/.test(parsed.protocol)) {
    return { url, timestamp, method: 'none', classification: 'skipped', skipReason: 'unsupported-scheme', httpStatus: null };
  }
  if (isExcludedHost(parsed.hostname)) {
    return { url, timestamp, method: 'none', classification: 'skipped', skipReason: 'private-or-internal', httpStatus: null };
  }
  // Checked before any request is made and before anything is persisted --
  // the username/password themselves are never read into the result,
  // never transmitted, never logged anywhere beyond this boolean fact.
  // The bookmark entry itself is untouched; only the scan is skipped.
  if (parsed.username || parsed.password) {
    return { url, timestamp, method: 'none', classification: 'skipped', skipReason: 'embedded-credentials', httpStatus: null };
  }
  const sensitiveReason = sensitiveUrlReason(parsed);
  if (sensitiveReason) {
    return { url, timestamp, method: 'none', classification: 'skipped', skipReason: 'sensitive-url', skipDetail: sensitiveReason, httpStatus: null };
  }

  let r = await fetchOnce(url, 'HEAD', timeoutMs, stopSignal);
  let method = 'HEAD';

  if (!r.ok || r.status === 405 || r.status === 501 || r.status === 404 || r.status === 410) {
    r = await fetchOnce(url, 'GET', timeoutMs, stopSignal);
    method = 'GET';
  }

  if (!r.ok) {
    return {
      url,
      timestamp,
      method,
      classification: 'connection-failed',
      httpStatus: null,
      errorMessage: r.message,
      timedOut: !!r.timedOut,
      responseTimeMs: r.responseTimeMs,
    };
  }

  // classification can only be 'not-found'/'gone' here if `r` came from the
  // GET fallback above (HEAD never reaches this point with those statuses
  // without having triggered the GET re-check), so method === 'GET' doubles
  // as the "confirmed via GET" signal for isConfirmedBroken() below.
  const classification = classify(r.status, r.redirected);
  return {
    url,
    timestamp,
    method,
    classification,
    httpStatus: r.status,
    finalUrl: r.finalUrl,
    redirected: r.redirected,
    responseTimeMs: r.responseTimeMs,
  };
}

export function isConfirmedBroken(result) {
  return !!result && (result.classification === 'not-found' || result.classification === 'gone') && result.method === 'GET';
}

// Export-exclusion decision for "exclude broken" filtering, both
// distribution options. An explicit manual verdict ('ok'/'broken') is the
// user's own authoritative decision and overrides the automated
// classification either way; 'unverified' or no record at all falls back
// to isConfirmedBroken() unchanged, so anything uncertain or untested stays
// protected exactly as before. Never mutates `result`/`manualRecord`.
export function isExcludedAsBroken(result, manualRecord) {
  if (manualRecord && manualRecord.state === 'ok') return false;
  if (manualRecord && manualRecord.state === 'broken') return true;
  return isConfirmedBroken(result);
}

// entries: [{ url, ... }]. onResult(entry, result) is called as each completes.
// shouldStop() is polled between dispatches so callers can cancel a run.
// `onStart(entry)` (optional) fires the instant a request is dispatched --
// before any network activity happens, not when it completes -- so a caller
// can show "currently checking: <url>" live scan-activity text. Purely
// additive: defaults to a no-op, so every existing caller is unaffected.
export function runLinkTests(entries, { concurrency = 5, perDomainLimit = 2, timeoutMs = 10000, onResult = () => {}, onStart = () => {}, shouldStop = () => false } = {}) {
  return new Promise((resolve) => {
    const queue = entries.slice();
    const hostActive = new Map();
    let active = 0;
    let stopped = false;
    // One AbortController shared by every request in this run. Aborting it
    // ONCE, the instant stop is detected, is what actually cancels
    // in-flight requests (see browserFetchProbe) -- previously nothing
    // aborted them, so pump() only ever stopped scheduling NEW requests
    // and had to wait out whatever was already in flight.
    const stopController = new AbortController();
    // pump() is otherwise only re-entered when a request completes via its
    // own .finally() -- with every slot full and every one of them
    // genuinely hung (the exact scenario Stop exists for), nothing would
    // ever re-check shouldStop() at all without this. 150ms is responsive
    // enough to feel immediate without meaningfully polling.
    const stopPoll = setInterval(() => {
      if (!stopped && shouldStop()) pump();
    }, 150);

    function hostOf(url) {
      const p = safeUrlParse(url);
      return p ? p.hostname : '';
    }

    function pump() {
      if (stopped) {
        // A request that was already in flight when stop was requested
        // still calls pump() via its own .finally() when it completes --
        // that call must still be allowed to resolve once it's the last
        // one, or a stop requested while anything is active hangs forever
        // (the caller's await never returns, scanActive never resets).
        if (active === 0) { clearInterval(stopPoll); resolve(); }
        return;
      }
      if (shouldStop()) {
        stopped = true;
        stopController.abort();
        if (active === 0) { clearInterval(stopPoll); resolve(); }
        return;
      }
      while (active < concurrency) {
        let chosenIdx = -1;
        for (let i = 0; i < queue.length; i++) {
          const h = hostOf(queue[i].url);
          if ((hostActive.get(h) || 0) < perDomainLimit) {
            chosenIdx = i;
            break;
          }
        }
        if (chosenIdx === -1) break;
        const entry = queue.splice(chosenIdx, 1)[0];
        const h = hostOf(entry.url);
        hostActive.set(h, (hostActive.get(h) || 0) + 1);
        active++;
        onStart(entry);
        testOneUrl(entry.url, { timeoutMs, stopSignal: stopController.signal })
          .then((result) => {
            // Discard anything resolving after stop was requested --
            // typically a cancelled/aborted in-flight request, which must
            // never be recorded as a genuine "connection failed" result.
            // This also means the scan can be cleanly restarted/retested
            // later: the URL stays untested rather than wrongly marked
            // broken. completed results already delivered before this
            // point are never touched.
            if (!stopped) onResult(entry, result);
          })
          .finally(() => {
            hostActive.set(h, (hostActive.get(h) || 0) - 1);
            active--;
            pump();
          });
      }
      if (queue.length === 0 && active === 0) { clearInterval(stopPoll); resolve(); }
    }

    pump();
  });
}
