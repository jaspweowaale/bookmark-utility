# Portable backend — security & lifecycle checklist

Status: prototype-stage verification, 2026-12-03. Covers the Go backend
(`main.go`) that the portable Bookmark Utility uses to provide real
networking and file-based storage to the same shared JS engine the browser
add-on uses. Each item below states what was actually tested, not assumed.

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
| Concurrency limits | **Not separately enforced in Go** | The existing JS-side orchestration (`runLinkTests`, concurrency 5 / per-domain 2) is unchanged and still governs request pacing; the Go server itself has no additional server-side cap. Flagged as a gap for a production pass, not a silent omission. |
| Response-size limits | **N/A by design** | Response bodies are never read at all (`defer resp.Body.Close()` with no read) — matches the existing browser-extension behavior of cancelling the body. No size limit needed because nothing is read. |
| TLS certificate verification preserved | **Verified by code review** | No `tls.Config` is constructed anywhere in `main.go`; Go's default `http.Client`/`http.Transport` verifies certificates unless explicitly told not to, and nothing here tells it not to. |
| No arbitrary filesystem access via the local interface | **Verified** | `/api/storage/*` only accepts a `store` name checked against a fixed whitelist (`allowedStores`) before building any file path — an unknown store name is rejected, never used to construct a path. |
| Clear Exit function | **Verified** | `/api/exit` endpoint, called directly via `fetch()`: returned `200 {"ok":true}` and the process exited (confirmed by PID no longer existing). |
| Closing the application actually terminates the backend | **Verified**, two mechanisms | (1) Explicit exit as above. (2) Heartbeat watchdog: with no `/api/heartbeat` ping ever sent, the process self-terminated after ~15s (log line `no heartbeat for 15.0s, shutting down`, then confirmed gone). Never relies on tab-close detection alone, per instruction. |
| No permanently running service / scheduled task / autostart | **True by construction** | Nothing in this codebase registers a Windows service, Task Scheduler entry, or Run-key autostart anywhere — the process only exists while explicitly launched, and self-terminates per the watchdog above if abandoned. |

## Known gaps, stated plainly (prototype stage, not yet a release)

- No server-side concurrency cap (relies entirely on the JS orchestration layer, which is already correct, but a malicious/buggy frontend talking directly to the API could in principle fire more concurrent probes than intended — low risk given the frontend is also locally-trusted code, but worth hardening before a real release).
- The storage adapter only implements the `results` store's actual semantics (keyed on `url`) for this prototype; the other five IndexedDB stores (`flags`, `backups`, `settings`, `reviewWorkspace`, `manualVerification`) are whitelisted at the path layer but not given correct per-store key semantics yet — not needed by the prototype's minimal portable UI, which only persists scan results.
- `Invoke-CdpRealClick`-driven synthetic click on the in-page "Exit Application" button did not reliably trigger the handler during automated testing (the identical underlying API call, invoked directly, worked every time) — consistent with similar synthetic-click flakiness observed elsewhere this session; the button's own wiring is standard and not suspected to be the actual defect, but a human click should be confirmed before release sign-off.
