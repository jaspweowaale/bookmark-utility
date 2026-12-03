# Redirect-classification testing — methodology and results (2026-12-03)

## The problem this resolves

`FUNCTIONAL_VERIFICATION_MATRIX.md` had flagged portable-backend redirect
classification as "exercised as part of the benchmark mix but not
individually asserted." A later session discovered *why* that's hard: the
only available real-network target was the project's own LAN-hosted fixture
server (`tests/fixtures/server.py`, Bob's Mac), and the backend's own
redirect-safety rule (`probeCheckRedirect` in `main.go`) correctly refuses
to follow *any* redirect landing on a private/internal address —
`isExcludedHost()` classifies the fixture server's own LAN address as
exactly that. So a redirect test against this fixture server always fails
with `"redirect target is a private/internal address, refused"` — proof
the safety filter works, not a product defect, but also a structural dead
end for validating the redirect-*following* logic itself this way.

Two complementary approaches replace it. Neither weakens, bypasses, or
disables `probeCheckRedirect`/`isExcludedHost` — both exercise it as-is.

## 1. Mocked-transport unit tests — `main_test.go`

Pure Go tests, no network, no fixture server, no CDP, fully deterministic,
runtime ~1.3s. A fake `http.RoundTripper` stands in for the real network;
`sharedClient`'s `CheckRedirect` is left untouched (extracted to a named
function, `probeCheckRedirect`, purely so the test file can reuse the exact
production logic rather than re-implementing it — zero behavior change,
confirmed by the full suite passing identically before/after the
extraction).

| Test | Proves |
|---|---|
| `TestIsExcludedHost` | Table test of the safety filter itself: public hosts/IPs pass, loopback/private/link-local IPv4+IPv6, bare hostnames, and `.local`/`.internal`/`.lan`/`.home` suffixes are all excluded. |
| `TestDoProbe_PlainSuccess_NoRedirect` | A normal 200 is not misclassified as a redirect. |
| `TestDoProbe_SingleRedirect_ClassifiedAsRedirected` | One redirect hop is followed and correctly flagged `Redirected: true` with the right `FinalURL`. |
| `TestDoProbe_RedirectChain_NineHops_MaximumAllowed_Succeeds` | The longest chain the 10-hop cap permits (9 redirects, 10 requests) succeeds. **This corrected an initial wrong assumption in the test itself** — `via` counts requests already made, not hops remaining, so the true boundary is 9, not 10; the test caught its own off-by-one before it could hide a wrong expectation. |
| `TestDoProbe_RedirectChain_TenHops_ExceedsCap_Fails` | One hop past that boundary is correctly refused. |
| `TestDoProbe_RedirectLoop_TerminatesViaCap_NeverHangs` | A true A→A redirect loop (to a public-looking host) terminates via the generic 10-hop cap within a bounded 3s test window — never hangs. |
| `TestDoProbe_RedirectToPrivateAddress_Refused` | A redirect from a public-looking host to a private IP is refused with the exact production message. |
| `TestDoProbe_RedirectLoopToLoopbackAddress_RefusedNotJustCapped` | Reproduces the real fixture-server finding deterministically: a loop to a loopback/private host is refused on the *first* hop by `isExcludedHost`, not merely eventually capped — two independent mechanisms, both proven separately. |
| `TestDoProbe_Timeout_ContextDeadlineRespected` | A slow target against a short `timeoutMs` is correctly reported `TimedOut: true`, and the test itself completes in well under 1s. |
| `TestProbeCheckRedirect_DirectUnitTest` | Calls `probeCheckRedirect` directly (bypassing `doProbe`/`sharedClient` entirely) to pin the exact `len(via)` boundary (9 allowed, 10 refused) against a hand-built request. |

Run: `go test -v -timeout 30s ./...` from the project root (requires the Go
toolchain; see HANDOVER_20261203.md's correction addendum for the install
path). `go vet ./...` is also clean.

## 2. Live, bounded test against a public endpoint — `httpbin.org`

`httpbin.org` was chosen because it's a long-established, purpose-built
public HTTP testing service (not a production site, not scraped, designed
specifically to be hit by test suites like this one) and resolves to a
genuinely public address — passing `isExcludedHost` on its own merits, not
because the filter was loosened.

**Reachability was checked before relying on it**: `httpbin.org/get` and
`/redirect/1` both behaved correctly via a plain PowerShell request first
(decoupling "is the product broken" from "is the external site down").
Separately, `Invoke-WebRequest -MaximumRedirection 0` against `httpbin.org`
threw `"Operation is not valid due to the current state of the object"` —
a known Windows PowerShell 5.1 (Desktop edition, not PowerShell 7)
`HttpWebRequest` quirk when redirects are disabled this way, **unrelated to
httpbin.org or the product** (confirmed by the same site working correctly
without that flag). `httpstat.us` was tried as an alternative and found
genuinely unreachable from this network at the time (`"The underlying
connection was closed"` even for a plain 200) — recorded as an external
service/network issue, not used further, not treated as a product defect.

**Test run**, via the real built `bookmarkutility.exe`'s `/api/probe`
(disposable scratch directory, `BKU_NO_AUTOOPEN=1`, never a real browser,
process launched and `/api/exit`-terminated within the same bounded
script):

| Target | Result |
|---|---|
| `httpbin.org/get` | `ok:true, status:200`, not redirected — baseline. |
| `httpbin.org/redirect/1` | `ok:true, status:200, redirected:true, finalUrl=".../get"` — **first live, real-network confirmation of redirect-following working end-to-end through the actual product.** |
| `httpbin.org/status/404` | `ok:true, status:404` — confirmed-dead candidate, consistent with existing unit-tested classification. |
| `httpbin.org/status/500` | `ok:true, status:500` — correctly distinct from 404/410, not misclassified as confirmed-dead. |

Process confirmed exited after `/api/exit`; scratch directory removed
afterward; no artifact left in the shared project tree.

## Distinguishing external failures from product defects (the standing rule here)

- `httpstat.us` being unreachable → external service/network, not logged
  against the product, not retried further this session.
  `Invoke-WebRequest -MaximumRedirection 0` failing → a client-tool (PS5.1)
  quirk, isolated by testing without that flag before concluding anything
  about `httpbin.org` or the backend.
- Every result actually attributed to the product above was obtained
  through the real built exe's real `/api/probe` endpoint, not simulated.

## What remains out of scope here

Extension-side (browser add-on) redirect classification is unaffected by
this work and remains blocked exactly as `FUNCTIONAL_VERIFICATION_MATRIX.md`
already describes: it needs the one-time optional-host-permission human
click (`CONSOLIDATED_INTERACTIVE_CHECKLIST.md` item 1) before any real
network request — including to `httpbin.org` — can be attempted from the
extension context at all.
