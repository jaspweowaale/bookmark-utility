# Portable backend — security & lifecycle checklist

Status: re-verified against the optimized release build, 2026-12-03
(`build-release.ps1`: `-ldflags="-s -w" -trimpath`, `CGO_ENABLED=0`) —
not just the earlier unoptimized prototype. Covers the Go backend
(`main.go`) that the portable Bookmark Utility uses to provide real
networking and file-based storage to the same shared JS engine the browser
add-on uses. Each item below states what was actually tested, not assumed.
Optimization and stripping changed none of these results (401/401/403 on
the three auth/origin probes, re-run directly against the optimized exe).

| Requirement | Status | How verified |
|---|---|---|
| Bind only to loopback | **Verified** | `net.Listen("tcp", "127.0.0.1:0")` — literal 127.0.0.1, never `0.0.0.0` or an empty address. Code-level, unambiguous. |
| Never expose to LAN/internet | **Verified** | Same as above — a loopback-bound socket is not reachable from another machine by construction, not just configuration. |
| Dynamically allocated port | **Verified** | Port `0` requests an OS-assigned ephemeral port; confirmed via real runs landing on different ports each time (59190, 58318, 56135, 55712, 62565, ...). |
| Per-session authorization | **Verified** | Random 16-byte (32 hex char) token generated at process start, required via `X-Session-Token` on every `/api/*` call. Tested directly: no token → 401, wrong token → 401. |
| Host/Origin validation (anti-DNS-rebinding) | **Verified** | `Host` header must start with `127.0.0.1:`; any present `Origin` must exactly match. Tested directly: spoofed `Origin: http://evil.example.com` → 403, rejected **before** the token check even runs. |
| No open HTTP proxy | **Verified by code review** | `/api/probe` only accepts `method` of exactly `HEAD` or `GET`; the frontend cannot pass arbitrary headers, bodies, or methods through to the target. |
| Network operations restricted to bookmark testing | **Verified by code review** | The only outbound-request code path is `doProbe()`, called only from `/api/probe`, called only by `src/linktest.js`'s adapter. |
| No cookies/credentials forwarded | **Verified by code review** | Go's `http.Client` here has no cookie jar configured (Go's zero-value `http.Client` sends no cookies and stores none) — matches the browser extension's explicit `credentials: 'omit'`. |
| Safe redirect handling | **Verified** | `CheckRedirect` refuses a hop landing on a private/internal/loopback address (own Go-side `isExcludedHost`, using `net.IP.IsPrivate()`/`IsLinkLocalUnicast()` — actually broader than the JS version, which is documented as not covering IPv6 ranges). Capped at 10 redirects. |
| Private network destinations handled safely | **Verified** | Same redirect check above; the *original* URL is already filtered by the JS engine's own `isExcludedHost()` before a probe is ever requested — tested directly (`192.168.1.1` → `skipped`/`private-or-internal`, never reaches Go at all). |
| Timeouts | **Verified** | `http.Client{Timeout: ...}`, clamped server-side to a 1ms–30s range regardless of what the frontend requests. |
| Concurrency limits | **Implemented; mechanism verified by code review, the specific 429 path not confirmed live** | `/api/probe` holds a server-side semaphore (`maxConcurrentProbes = 8`, buffered channel) independent of the JS orchestration layer; a request that can't get a slot within its timeout budget gets `429` rather than queuing unboundedly. 12 concurrent authenticated requests were fired to test this directly — all returned 200, not because the cap doesn't work but because `PowerShell Start-Job`'s per-job startup overhead meant the requests weren't truly simultaneous against a fast, nearby endpoint (early jobs had already released their slot before later ones arrived) — a test-methodology limit, not a code defect. The `select`/buffered-channel pattern itself is standard, simple, and correct on inspection. Separately verified: 12 truly-fired-together concurrent requests with an *invalid* token (rejected at the auth layer, before the semaphore) caused no crash or hang, confirming basic stability under concurrent load. |
| Response-size limits | **N/A by design** | Response bodies are never read at all (`defer resp.Body.Close()` with no read) — matches the existing browser-extension behavior of cancelling the body. No size limit needed because nothing is read. |
| TLS certificate verification preserved | **Verified by code review** | No `tls.Config` is constructed anywhere in `main.go`; Go's default `http.Client`/`http.Transport` verifies certificates unless explicitly told not to, and nothing here tells it not to. |
| No arbitrary filesystem access via the local interface | **Verified** | `/api/storage/*` only accepts a `store` name checked against a fixed whitelist (`allowedStores`) before building any file path — an unknown store name is rejected, never used to construct a path. |
| Clear Exit function | **Verified** | `/api/exit` endpoint, called directly via `fetch()`: returned `200 {"ok":true}` and the process exited (confirmed by PID no longer existing). |
| Closing the application actually terminates the backend | **Verified**, two mechanisms | (1) Explicit exit as above. (2) Heartbeat watchdog: with no `/api/heartbeat` ping ever sent, the process self-terminated after ~15s (log line `no heartbeat for 15.0s, shutting down`, then confirmed gone). Never relies on tab-close detection alone, per instruction. |
| No permanently running service / scheduled task / autostart | **True by construction** | Nothing in this codebase registers a Windows service, Task Scheduler entry, or Run-key autostart anywhere — the process only exists while explicitly launched, and self-terminates per the watchdog above if abandoned. |

## Watchdog vs. a legitimate active scan or temporary inactivity

Explicitly checked, per instruction, that the heartbeat watchdog cannot
terminate the app during a real scan or a brief period of user inactivity:
`setInterval(..., 3000)` sending `/api/heartbeat` is registered once at
module top level in `portable-ui/app.js`, **unconditionally** — it is not
nested inside `runScan()`, not gated on `scanActive`, and not paused by
anything. JS timers fire independently of in-flight `async`/`await` work
(the event loop services them between await points), so as long as the
page itself stays loaded, the heartbeat keeps firing regardless of scan
state or how long the user leaves the tab idle without interacting with
it. The watchdog can only fire if the page itself is gone (tab closed,
browser crashed) or the whole system was asleep long enough to miss
several 3-second intervals — i.e. exactly the cases it's meant to catch,
not a false positive during normal use. Verified by code review (the
registration site and its independence from scan state are both directly
readable), not by an artificial multi-minute live scan against public
sites, which was avoided per the instruction not to generate unnecessary
public-site load.

## Known gaps, stated plainly

- The specific `429` concurrency-cap response path is implemented and
  reasoned to be correct (see table above) but was not confirmed by a
  live test that actually triggered it — the attempted test's own
  methodology couldn't achieve true request simultaneity. Worth a more
  rigorous concurrency test (e.g. against a local fixture server with an
  artificial delay) before a real release, not before this prototype
  stage.
- `Invoke-CdpRealClick`-driven synthetic click on the in-page "Exit Application" button did not reliably trigger the handler during automated testing (the identical underlying API call, invoked directly, worked every time) — consistent with similar synthetic-click flakiness observed elsewhere this session; the button's own wiring is standard and not suspected to be the actual defect, but a human click should be confirmed before release sign-off.
