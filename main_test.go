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
	"fmt"
	"io"
	"net/http"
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
