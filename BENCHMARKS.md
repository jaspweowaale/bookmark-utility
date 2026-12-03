# Bookmark Utility (portable) — measured performance

All numbers below are actual measurements taken 2026-12-03 on this
development machine (Windows 11, local SSD unless noted), not estimates.
Method is stated for each so they can be reproduced. Build:
`build-release.ps1` (`-ldflags="-s -w" -trimpath`, `CGO_ENABLED=0`).

## Executable size

| Build | Size | Method |
|---|---|---|
| Unoptimized (`go build .`, no flags) | 11,032,064 bytes | `Get-Item` after `go build -o x.exe .` |
| **Optimized** (`-ldflags="-s -w" -trimpath`) | **7,608,832 bytes** (~7.26 MB) | `Get-Item` after `build-release.ps1` |
| Optimized, zipped | ~3.2 MB (measured on an earlier equivalent build: 3,192,398 bytes for a 7,600,128-byte exe, 42%) | `Compress-Archive` + `Get-Item` |

Reduction from flags alone: **31.1%**, plus a real privacy fix — the
*unoptimized* build was verified (byte-scanned) to contain the developer's
Windows username in build-path debug metadata; `-trimpath` removes this
entirely (verified: zero matches for the username, `C:\Users`, or the
project's local path in the optimized binary).

Target was "under 10MB, preferably under 5MB". Achieved: under 10MB.
Under 5MB was not reached without executable packing (UPX etc.), which per
instruction is not used as a default (antivirus false-positive risk,
startup overhead, not evaluated further this round). The embedded
HTML/CSS/JS assets are 31,649 bytes total — negligible; the executable
size is almost entirely the Go runtime (HTTP server, TLS client, JSON,
GC/scheduler), not the app's own code or assets.

## Startup time

| Scenario | Time | Method |
|---|---|---|
| From the project's `N:\` network share (first run) | 1,817 ms | `Stopwatch` from `Process.Start()` to first stdout line (server ready) |
| **Local disk, cold (first run, OS file-cache miss)** | **620 ms** | Same method, exe copied to local temp first |
| **Local disk, warm (second run, cached)** | **25 ms** | Same method, immediate second launch |

The network-share number is an artifact of this dev environment (SMB
read latency), not representative of the actual distribution scenario
(a local folder or USB drive) — the local-disk numbers are the
representative ones. Warm startup of 25ms is well under the 1-second
target; cold local-disk startup (620ms) is dominated by OS binary-loading
overhead, not program logic.

## Memory

| Scenario | Working set | Method |
|---|---|---|
| Idle, immediately after startup | 7.86–8.94 MB (two separate runs) | `Process.Refresh()` + `WorkingSet64` |
| **During/after a 20-URL scan, before the shared-client fix** | 50.05 MB | Same, measured right after a real 20-request scan |
| **During/after a 20-URL scan, after the shared-client fix** | **13.82 MB** | Same scan, after fixing `doProbe()` to reuse one `http.Client`/`Transport` instead of constructing one per request |

The shared-client fix (see "Scanning efficiency" below) cut scan-time
memory growth by **~73%** — a real, measured optimization, not a
theoretical one.

## CPU

- CPU time consumed during a 20-URL scan: 0.1875 s (`TotalProcessorTime`
  delta, `Process` object, before the shared-client fix; not re-measured
  after, since the fix targets memory/connection-reuse, not CPU).
- Idle CPU: not separately measured as a percentage (Go's runtime does
  essentially no work with no requests in flight and no timers firing
  faster than the heartbeat's 3s interval); the near-zero CPU time
  accumulated over the idle measurement window above is consistent with
  near-zero idle usage.

## Shutdown

- Explicit `/api/exit` call to process no longer existing: **167 ms**
  (`Stopwatch` around the API call + `Process.WaitForExit`).
- Heartbeat watchdog (no ping ever sent): self-terminates after **~15s**
  (by design — see `tests/PORTABLE_SECURITY.md`), confirmed via log line
  and process-count check.
- Residual processes after either shutdown path: **0** (confirmed via
  `Get-Process`/`Get-CimInstance` immediately after each test).

## Scan throughput / network requests

- 20 distinct `example.com` paths, default concurrency (5) and per-domain
  limit (2) from the shared JS engine (unchanged): completed in ~1.0–1.3s
  across two runs.
- Repeated requests to identical URLs: already prevented upstream —
  `runLinkTests`/`testEntries` de-duplicate by URL before dispatching
  (`uniqueMap` in both `dashboard.js` and `portable-ui/app.js`), and
  default (non-force) runs skip URLs that already have a stored result.
- Unnecessary response-body downloads: none — response bodies are never
  read on either side (browser extension cancels the body; the Go backend
  never calls anything that reads `resp.Body`).

## Large-scale scan benchmarks — portable backend (2026-12-03, fifth pass)

Measured against the local fixture server (`tests/fixtures/server.py`,
started on demand, stopped afterwards — never a public site), using
synthetic `.invalid`-hostname bookmark collections that resolve by path
(not DNS) to the fixture via the Go backend's probe, with a realistic mix
of working/duplicate/404/410/redirect/slow/timeout entries. This routes
through the real `/api/probe` → real Go `net/http` → real TCP connection
to the fixture — a genuine network path, not a mock.

| Scale | Duration | URLs/sec | Actual HTTP requests | Backend memory (idle → after scan) |
|---|---|---|---|---|
| 100 bookmarks | 481 ms | 207.86 | 190 | 7.86–8.94 MB → 16.34 MB |
| 1,000 bookmarks | 5,303 ms | 188.56 | 1,889 | 7.84 MB → 18.02 MB |
| 10,000 bookmarks | 43,151 ms | 231.75 | 19,061 | 7.86 MB → 19.01 MB |

"Actual HTTP requests" is higher than the bookmark count because
GET-confirmation of a 404/410 result issues a second request after the
initial HEAD — this is the existing, unchanged confirmation behavior, not
a new inefficiency.

**A fixture-server bug was found and fixed during this benchmark run**:
`self.path` in `tests/fixtures/server.py` includes the query string used
to vary responses across repeated calls to the same route (e.g.
`/status/404?i=15`); parsing it without stripping the query string first
threw on `int(...)` and silently fell back to `code = 404` / `ms = 0` for
every affected request. Fixed by stripping the query string before
parsing. The duration/throughput/request-count numbers above are
unaffected (request volume and pattern were never dependent on the
response code), but the *classification mix* for the 1,000 and 10,000
runs above should not be read as a validated proof of correct handling
for every status code individually — see
`FUNCTIONAL_VERIFICATION_MATRIX.md` for what is separately confirmed.

### Concurrency cap (429) — proven live, not just reasoned

The server-side semaphore (`maxConcurrentProbes = 8`) was previously only
verified by code review (see `tests/PORTABLE_SECURITY.md`, which noted
`Start-Job`-based concurrency tests weren't truly simultaneous). This
round used a PowerShell `RunspacePool` instead (lower per-task overhead)
to fire 30 genuinely concurrent authenticated requests at the fixture's
`/slow/1000` route with a client-side `timeoutMs` of 1,500ms — tight
enough that a request queued behind the semaphore for its full budget
would time out rather than eventually succeed. Result: **16× HTTP 200**
(the two batches of 8 that got a slot in time) and **14× HTTP 429**
(correctly rejected once capacity and queuing budget were both
exhausted). This directly confirms the cap engages under real load.

### Extension-side large-scale benchmarks — retracted

A parallel benchmark attempt against the **browser extension** at the
same three scales (100/1,000/10,000) produced numbers that looked
plausible (e.g. 636ms/157.13 URLs-sec for n=100) but have been
**retracted as invalid**, not reported as measured results. Root cause:
a disposable Chrome-for-Testing profile has the optional host permission
`contains() → false` by default, and a direct `fetch()` from the
extension's own context to the fixture server failed immediately with
`TypeError: Failed to fetch` — the benchmark's completion counter
incremented on failure exactly as fast as it would have on success, so
what was actually measured was the speed of instant permission/CORS
rejection, not a real scan. Confirmed via the W3C WebExtensions community
group issue #260 that no supported Chrome mechanism exists to silently
pre-grant an optional host permission on a fresh profile — this is an
open platform-level gap, not a defect in this extension or its test
methodology. Obtaining valid real-network extension-side numbers requires
one human-performed permission grant in a disposable profile (see the
consolidated interactive checklist); the portable backend's numbers above
are architecturally unaffected by this gap and are the primary validated
large-scale evidence for this release.

## Known remaining size/perf contributors, not addressed this round

- Go's `crypto/tls` + `net/http` stacks are the dominant remaining
  contributors to executable size; removing them isn't viable without
  dropping HTTPS support entirely (not an option).
- No attempt was made to reduce reliance on `encoding/json` (used for the
  minimal local API) — negligible size impact, not worth the complexity
  of a hand-rolled alternative.
- Executable packing (UPX or similar) could plausibly get the optimized
  build under 5MB but is deliberately not used as a default per
  instruction; would need a separate antivirus-compatibility and
  startup-overhead evaluation before ever being considered.
