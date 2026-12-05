package main

// Mocked-transport tests for the portable backend's networking adapter
// (doProbe / sharedClient / probeCheckRedirect / isExcludedHost). These use
// a fake http.RoundTripper -- no real socket, no real DNS, no dependency on
// any fixture server or public site -- specifically so redirect chains,
// redirect loops, timeouts, and the private-address safety filter can be
// exercised deterministically. The safety filter under test here
// (probeCheckRedirect / isExcludedHost) is the exact production function,
// never a reimplementation, and none of these tests weaken or bypass it.

import (
	"bytes"
	"context"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"testing"
	"time"
)

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(req *http.Request) (*http.Response, error) {
	return f(req)
}

func emptyBody() io.ReadCloser {
	return io.NopCloser(bytes.NewReader(nil))
}

// withMockClient temporarily swaps the package-level sharedClient for one
// backed by the given transport but using the SAME production
// probeCheckRedirect, then restores the original afterward. Only ever
// touches the test binary's in-memory client, never a file on disk.
func withMockClient(t *testing.T, rt http.RoundTripper, fn func()) {
	t.Helper()
	original := sharedClient
	sharedClient = &http.Client{Transport: rt, CheckRedirect: probeCheckRedirect}
	defer func() { sharedClient = original }()
	fn()
}

func TestIsExcludedHost(t *testing.T) {
	cases := []struct {
		host     string
		excluded bool
	}{
		{"example.com", false},
		{"sub.example.com", false},
		{"1.1.1.1", false},
		{"8.8.8.8", false},
		{"localhost", true},
		{"foo.localhost", true},
		{"router.local", true},
		{"nas.internal", true},
		{"printer.lan", true},
		{"hub.home", true},
		{"router", true},   // bare hostname, no dot
		{"nas", true},      // bare hostname, no dot
		{"127.0.0.1", true},
		{"10.0.0.5", true},
		{"172.16.0.5", true},
		{"192.168.1.222", true},
		{"169.254.1.1", true}, // link-local
		{"::1", true},         // IPv6 loopback
		{"fe80::1", true},     // IPv6 link-local
		{"100.64.0.1", true},  // RFC 6598 CGNAT / Tailscale-style range
		{"100.100.100.1", true},
		{"100.63.255.255", false}, // just below the /10 range
		{"100.128.0.1", false},    // just above the /10 range
	}
	for _, c := range cases {
		got := isExcludedHost(c.host)
		if got != c.excluded {
			t.Errorf("isExcludedHost(%q) = %v, want %v", c.host, got, c.excluded)
		}
	}
}

func TestDoProbe_PlainSuccess_NoRedirect(t *testing.T) {
	withMockClient(t, roundTripFunc(func(req *http.Request) (*http.Response, error) {
		return &http.Response{StatusCode: 200, Body: emptyBody(), Header: http.Header{}, Request: req}, nil
	}), func() {
		target, _ := http.NewRequest("GET", "http://example.invalid/ok", nil)
		result := doProbe(target.URL, "GET", 2*time.Second)
		if !result.Ok || result.Status != 200 || result.Redirected {
			t.Errorf("unexpected result: %+v", result)
		}
	})
}

func TestDoProbe_SingleRedirect_ClassifiedAsRedirected(t *testing.T) {
	withMockClient(t, roundTripFunc(func(req *http.Request) (*http.Response, error) {
		if req.URL.Path == "/start" {
			h := http.Header{}
			h.Set("Location", "http://example.invalid/final")
			return &http.Response{StatusCode: 302, Header: h, Body: emptyBody(), Request: req}, nil
		}
		return &http.Response{StatusCode: 200, Body: emptyBody(), Header: http.Header{}, Request: req}, nil
	}), func() {
		target, _ := http.NewRequest("GET", "http://example.invalid/start", nil)
		result := doProbe(target.URL, "GET", 2*time.Second)
		if !result.Ok || result.Status != 200 || !result.Redirected || result.FinalURL != "http://example.invalid/final" {
			t.Errorf("unexpected result: %+v", result)
		}
	})
}

func TestDoProbe_RedirectChain_NineHops_MaximumAllowed_Succeeds(t *testing.T) {
	// CheckRedirect's `via` holds requests already made (not the pending
	// one), and refuses once len(via) >= 10. So the longest chain that can
	// still succeed is 9 redirects (10 requests total: hop0..hop9) -- a
	// 10th redirect attempt is refused (covered by the test below).
	withMockClient(t, roundTripFunc(func(req *http.Request) (*http.Response, error) {
		var n int
		fmt.Sscanf(req.URL.Path, "/hop%d", &n)
		if req.URL.Path == "/hop9" {
			return &http.Response{StatusCode: 200, Body: emptyBody(), Header: http.Header{}, Request: req}, nil
		}
		h := http.Header{}
		h.Set("Location", fmt.Sprintf("http://example.invalid/hop%d", n+1))
		return &http.Response{StatusCode: 302, Header: h, Body: emptyBody(), Request: req}, nil
	}), func() {
		target, _ := http.NewRequest("GET", "http://example.invalid/hop0", nil)
		result := doProbe(target.URL, "GET", 2*time.Second)
		if !result.Ok || result.Status != 200 {
			t.Errorf("a 9-redirect chain (the maximum allowed) should succeed, got: %+v", result)
		}
	})
}

func TestDoProbe_RedirectChain_TenHops_ExceedsCap_Fails(t *testing.T) {
	withMockClient(t, roundTripFunc(func(req *http.Request) (*http.Response, error) {
		var n int
		fmt.Sscanf(req.URL.Path, "/hop%d", &n)
		if req.URL.Path == "/hop11" {
			return &http.Response{StatusCode: 200, Body: emptyBody(), Header: http.Header{}, Request: req}, nil
		}
		h := http.Header{}
		h.Set("Location", fmt.Sprintf("http://example.invalid/hop%d", n+1))
		return &http.Response{StatusCode: 302, Header: h, Body: emptyBody()}, nil
	}), func() {
		target, _ := http.NewRequest("GET", "http://example.invalid/hop0", nil)
		result := doProbe(target.URL, "GET", 2*time.Second)
		if result.Ok {
			t.Errorf("11-hop chain should be stopped by the 10-redirect cap, got: %+v", result)
		}
	})
}

func TestDoProbe_RedirectLoop_TerminatesViaCap_NeverHangs(t *testing.T) {
	withMockClient(t, roundTripFunc(func(req *http.Request) (*http.Response, error) {
		h := http.Header{}
		h.Set("Location", "http://example.invalid/loop")
		return &http.Response{StatusCode: 302, Header: h, Body: emptyBody()}, nil
	}), func() {
		target, _ := http.NewRequest("GET", "http://example.invalid/loop", nil)
		done := make(chan probeResult, 1)
		go func() { done <- doProbe(target.URL, "GET", 2*time.Second) }()
		select {
		case result := <-done:
			if result.Ok {
				t.Errorf("a true redirect loop must never succeed, got: %+v", result)
			}
		case <-time.After(3 * time.Second):
			t.Fatal("redirect loop was not bounded by the 10-hop cap -- probe hung")
		}
	})
}

func TestDoProbe_RedirectToPrivateAddress_Refused(t *testing.T) {
	withMockClient(t, roundTripFunc(func(req *http.Request) (*http.Response, error) {
		h := http.Header{}
		h.Set("Location", "http://192.168.1.5/internal-service")
		return &http.Response{StatusCode: 302, Header: h, Body: emptyBody()}, nil
	}), func() {
		target, _ := http.NewRequest("GET", "http://example.invalid/public-looking", nil)
		result := doProbe(target.URL, "GET", 2*time.Second)
		if result.Ok {
			t.Errorf("redirect to a private address must be refused, got: %+v", result)
		}
		if result.Message == "" || !contains(result.Message, "private/internal address, refused") {
			t.Errorf("expected the private-address refusal message, got: %q", result.Message)
		}
	})
}

func TestDoProbe_RedirectLoopToLoopbackAddress_RefusedNotJustCapped(t *testing.T) {
	// Distinguishes the two independent safety mechanisms: a loop to a
	// PUBLIC-looking host is stopped by the 10-hop cap (tested above); a
	// loop to a loopback/private host must be refused immediately by
	// isExcludedHost on the very first redirect hop, not merely eventually
	// capped. This reproduces, deterministically, the exact real-network
	// behavior observed testing against the Bob-hosted fixture server's
	// own /redirect-loop route (which lives on a private LAN address).
	withMockClient(t, roundTripFunc(func(req *http.Request) (*http.Response, error) {
		h := http.Header{}
		h.Set("Location", "http://127.0.0.1:8899/redirect-loop")
		return &http.Response{StatusCode: 302, Header: h, Body: emptyBody()}, nil
	}), func() {
		target, _ := http.NewRequest("GET", "http://127.0.0.1:8899/redirect-loop", nil)
		result := doProbe(target.URL, "GET", 2*time.Second)
		if result.Ok || !contains(result.Message, "private/internal address, refused") {
			t.Errorf("expected immediate private-address refusal, got: %+v", result)
		}
	})
}

func TestDoProbe_Timeout_ContextDeadlineRespected(t *testing.T) {
	withMockClient(t, roundTripFunc(func(req *http.Request) (*http.Response, error) {
		select {
		case <-req.Context().Done():
			return nil, req.Context().Err()
		case <-time.After(2 * time.Second):
			return &http.Response{StatusCode: 200, Body: emptyBody(), Header: http.Header{}, Request: req}, nil
		}
	}), func() {
		target, _ := http.NewRequest("GET", "http://example.invalid/slow", nil)
		start := time.Now()
		result := doProbe(target.URL, "GET", 50*time.Millisecond)
		elapsed := time.Since(start)
		if result.Ok || !result.TimedOut {
			t.Errorf("expected a timed-out result, got: %+v", result)
		}
		if elapsed > 1*time.Second {
			t.Errorf("timeout test itself must stay bounded, took %v", elapsed)
		}
	})
}

func TestProbeCheckRedirect_DirectUnitTest(t *testing.T) {
	// Bypasses doProbe/sharedClient entirely -- calls the production
	// safety function directly with a hand-built request/via list.
	privateReq, _ := http.NewRequest("GET", "http://10.0.0.1/x", nil)
	if err := probeCheckRedirect(privateReq, nil); err == nil {
		t.Error("expected probeCheckRedirect to refuse a private-address target")
	}

	publicReq, _ := http.NewRequest("GET", "http://example.invalid/x", nil)
	if err := probeCheckRedirect(publicReq, nil); err != nil {
		t.Errorf("expected probeCheckRedirect to allow a public-looking target, got: %v", err)
	}

	via := make([]*http.Request, 10)
	if err := probeCheckRedirect(publicReq, via); err == nil {
		t.Error("expected probeCheckRedirect to refuse the 11th hop (len(via)==10)")
	}

	via9 := make([]*http.Request, 9)
	if err := probeCheckRedirect(publicReq, via9); err != nil {
		t.Errorf("expected probeCheckRedirect to allow the 10th hop (len(via)==9), got: %v", err)
	}
}

// --- safeDialContext: the deeper, DNS-resolution-level safety check -----
// (closes the gap that hostname-TEXT checks like isExcludedHost/
// probeCheckRedirect cannot: a public-looking hostname that resolves to a
// private/internal address). lookupIPAddr is swapped for a fake resolver
// so these are deterministic and require no real DNS or network access,
// same philosophy as withMockClient above.

func withMockResolver(t *testing.T, fn func(ctx context.Context, host string) ([]net.IPAddr, error), run func()) {
	t.Helper()
	original := lookupIPAddr
	lookupIPAddr = fn
	defer func() { lookupIPAddr = original }()
	run()
}

func TestSafeDialContext_RefusesWhenResolvedAddressIsPrivate(t *testing.T) {
	withMockResolver(t, func(ctx context.Context, host string) ([]net.IPAddr, error) {
		return []net.IPAddr{{IP: net.ParseIP("192.168.1.50")}}, nil
	}, func() {
		_, err := safeDialContext(context.Background(), "tcp", "public-looking.invalid:80")
		if err == nil {
			t.Fatal("expected refusal when the resolved address is private, got no error")
		}
		if !contains(err.Error(), "private/internal address") {
			t.Errorf("expected the private-address refusal message, got: %q", err.Error())
		}
	})
}

func TestSafeDialContext_RefusesIfAnyResolvedAddressIsPrivate_EvenIfNotFirst(t *testing.T) {
	// A multi-answer DNS response where only ONE of several addresses is
	// private must still refuse entirely -- never silently pick the
	// "safe-looking" address and connect to that one, since which address
	// actually gets used for the real connection is not something this
	// layer controls once past validation.
	withMockResolver(t, func(ctx context.Context, host string) ([]net.IPAddr, error) {
		return []net.IPAddr{
			{IP: net.ParseIP("203.0.113.9")}, // TEST-NET-3, public-range
			{IP: net.ParseIP("10.0.0.5")},    // private
		}, nil
	}, func() {
		_, err := safeDialContext(context.Background(), "tcp", "public-looking.invalid:80")
		if err == nil {
			t.Fatal("expected refusal when ANY resolved address is private, got no error")
		}
	})
}

func TestSafeDialContext_AllowsResolvedPublicAddress_ThroughToTheRealDialAttempt(t *testing.T) {
	// 203.0.113.0/24 is TEST-NET-3 (RFC 5737) -- reserved for
	// documentation, guaranteed not to have a real listener, safe to dial
	// without ever reaching an actual external service. A short-deadline
	// context makes the resulting connect failure/timeout fast. The point
	// of this test is what error we get: a real dial-level failure, NOT
	// our own "private/internal address, refused" message -- proving the
	// safety check itself did not block a legitimate public address.
	withMockResolver(t, func(ctx context.Context, host string) ([]net.IPAddr, error) {
		return []net.IPAddr{{IP: net.ParseIP("203.0.113.7")}}, nil
	}, func() {
		ctx, cancel := context.WithTimeout(context.Background(), 300*time.Millisecond)
		defer cancel()
		_, err := safeDialContext(ctx, "tcp", "public-looking.invalid:80")
		if err == nil {
			t.Fatal("expected a real connection failure (nothing listens on TEST-NET-3), got success")
		}
		if contains(err.Error(), "private/internal address") {
			t.Errorf("a public resolved address must not be refused by our own check, got: %q", err.Error())
		}
	})
}

func TestSafeDialContext_RefusesWhenHostnameItselfIsAnExcludedLiteral(t *testing.T) {
	// Self-contained check: even if isExcludedHost somehow wasn't already
	// applied upstream, safeDialContext refuses a private IP literal
	// address on its own, without needing to consult the (unused in this
	// case) mock resolver at all.
	_, err := safeDialContext(context.Background(), "tcp", "192.168.1.1:80")
	if err == nil || !contains(err.Error(), "private/internal address") {
		t.Errorf("expected refusal for a private IP literal, got: %v", err)
	}
}

func TestSafeDialContext_ProxyConfigured_DefersEntirelyRatherThanRefusingAPrivateProxyAddress(t *testing.T) {
	// A corporate/LAN proxy is commonly and legitimately on a private
	// address. If a proxy is configured, safeDialContext must defer to it
	// rather than refuse -- otherwise turning on proxy support would
	// silently break the exact proxy configurations it's meant to respect.
	// Swaps proxyFunc directly rather than the HTTP_PROXY env var --
	// http.ProxyFromEnvironment reads the environment exactly once per
	// process (internal sync.Once) and would silently ignore a change made
	// here, inside an already-running test binary.
	originalProxyFunc := proxyFunc
	proxyFunc = func(req *http.Request) (*url.URL, error) {
		return url.Parse("http://192.168.1.99:3128")
	}
	defer func() { proxyFunc = originalProxyFunc }()

	withMockResolver(t, func(ctx context.Context, host string) ([]net.IPAddr, error) {
		t.Error("lookupIPAddr must not be consulted at all when a proxy is configured for this host")
		return nil, fmt.Errorf("should not be called")
	}, func() {
		ctx, cancel := context.WithTimeout(context.Background(), 300*time.Millisecond)
		defer cancel()
		_, err := safeDialContext(ctx, "tcp", "public-looking.invalid:80")
		// A real dial to the (nonexistent, on this test machine) proxy
		// address is expected to fail -- the point is WHICH failure: not
		// our own refusal, and the resolver above must never be invoked.
		if err != nil && contains(err.Error(), "private/internal address") {
			t.Errorf("must defer to the configured proxy, not refuse it as a private address: %v", err)
		}
	})
}

func contains(haystack, needle string) bool {
	return len(haystack) >= len(needle) && indexOf(haystack, needle) >= 0
}

func indexOf(s, sub string) int {
	for i := 0; i+len(sub) <= len(s); i++ {
		if s[i:i+len(sub)] == sub {
			return i
		}
	}
	return -1
}
