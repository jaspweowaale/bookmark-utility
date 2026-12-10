// Bookmark Utility — portable backend prototype.
//
// Narrow responsibility, by design: perform the actual outbound HTTP probe
// (the one thing a plain browser page cannot do reliably — see the CORS
// proof-of-concept this was built to address) and persist data beside the
// executable. Every classification/duplicate/import-export RULE still
// lives in src/*.js, embedded and served unchanged — this file never
// re-implements those rules, only the raw networking/storage primitives
// the shared JS engine's two adapter points call out to.
//
// Security posture (see tests/PORTABLE_SECURITY.md for the full checklist):
// binds to 127.0.0.1 only, random OS-assigned port, every /api/ request
// requires a per-launch session token AND a Host-header check that defends
// against DNS rebinding, no response bodies are ever read (matches the
// existing browser-extension behavior of cancelling the body), redirects
// are refused if they land on a private/internal address, explicit /api/exit
// plus a heartbeat watchdog so the process does not outlive its UI.
package main

import (
	"context"
	"crypto/rand"
	"embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"time"
)

//go:embed portable-ui src icons
var webFS embed.FS

var (
	sessionToken  string
	dataDir       string
	srv           *http.Server
	lastHeartbeat time.Time
	heartbeatMu   sync.Mutex
	storeMu       sync.Mutex
	probeSem      = make(chan struct{}, maxConcurrentProbes)
)

// Server-side concurrency cap, independent of the JS orchestration layer's
// own (correct) concurrency=5/per-domain=2 limits — this is a backstop so
// a buggy or compromised frontend talking directly to the API can't fire
// unbounded concurrent outbound requests, not a throughput tuning knob.
const maxConcurrentProbes = 8

// Generous on purpose: a real user alt-tabbing away to read instructions
// backgrounds the tab, and Chrome throttles a backgrounded page's
// setInterval (the heartbeat's own mechanism) -- a tight timeout here
// self-terminates the backend out from under completely normal use, not
// just a genuinely abandoned tab.
const heartbeatTimeout = 120 * time.Second

func main() {
	tokenBytes := make([]byte, 16)
	if _, err := rand.Read(tokenBytes); err != nil {
		log.Fatal(err)
	}
	sessionToken = hex.EncodeToString(tokenBytes)

	exePath, err := os.Executable()
	if err != nil {
		log.Fatal(err)
	}
	dataDir = filepath.Join(filepath.Dir(exePath), "bookmark-utility-data")
	if err := os.MkdirAll(dataDir, 0700); err != nil {
		log.Fatal(err)
	}

	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		log.Fatal(err)
	}
	port := listener.Addr().(*net.TCPAddr).Port

	mux := http.NewServeMux()
	mux.HandleFunc("/", serveIndex)
	mux.Handle("/portable-ui/", http.FileServer(http.FS(webFS)))
	mux.Handle("/src/", http.FileServer(http.FS(webFS)))
	mux.Handle("/icons/", http.FileServer(http.FS(webFS)))
	mux.HandleFunc("/api/probe", withAuth(handleProbe))
	mux.HandleFunc("/api/storage/put", withAuth(handleStoragePut))
	mux.HandleFunc("/api/storage/get", withAuth(handleStorageGet))
	mux.HandleFunc("/api/storage/getAll", withAuth(handleStorageGetAll))
	mux.HandleFunc("/api/storage/delete", withAuth(handleStorageDelete))
	mux.HandleFunc("/api/storage/clear", withAuth(handleStorageClear))
	mux.HandleFunc("/api/exit", withAuth(handleExit))
	mux.HandleFunc("/api/heartbeat", withAuth(handleHeartbeat))

	srv = &http.Server{Handler: mux}

	lastHeartbeat = time.Now()
	go heartbeatWatchdog()
	go storageFlushLoop()

	addr := fmt.Sprintf("http://127.0.0.1:%d/", port)
	fmt.Printf("Bookmark Utility (portable prototype) running at %s\n", addr)
	fmt.Println("Data folder:", dataDir)
	if os.Getenv("BKU_NO_AUTOOPEN") == "" {
		openBrowser(addr)
	} else {
		fmt.Println("BKU_NO_AUTOOPEN set — not launching a browser automatically.")
	}

	if err := srv.Serve(listener); err != nil && err != http.ErrServerClosed {
		log.Println(err)
	}
}

func openBrowser(u string) {
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		cmd = exec.Command("cmd", "/c", "start", "", u)
	case "darwin":
		cmd = exec.Command("open", u)
	default:
		cmd = exec.Command("xdg-open", u)
	}
	_ = cmd.Start()
}

func serveIndex(w http.ResponseWriter, r *http.Request) {
	if r.URL.Path != "/" {
		http.NotFound(w, r)
		return
	}
	data, err := webFS.ReadFile("portable-ui/index.html")
	if err != nil {
		http.Error(w, "not found", http.StatusNotFound)
		return
	}
	injected := fmt.Sprintf(`<script>window.__SESSION_TOKEN__=%q;</script></head>`, sessionToken)
	html := strings.Replace(string(data), "</head>", injected, 1)
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	// Every process restart mints a fresh sessionToken embedded directly in
	// this response -- a cached copy of this exact page would carry a now-
	// wrong token, failing every /api/ call (including the heartbeat) with
	// 401 silently (the frontend's heartbeat call swallows its own errors).
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write([]byte(html))
}

// withAuth enforces: request actually arrived addressed to 127.0.0.1 (Host
// header — defeats DNS rebinding, since a rebound page's browser-set Host
// header still names the attacker's domain, not 127.0.0.1), any Origin
// header present must match exactly, and the per-launch session token
// must be correct. No request reaches a handler without all three.
func withAuth(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !strings.HasPrefix(r.Host, "127.0.0.1:") {
			http.Error(w, "forbidden", http.StatusForbidden)
			return
		}
		if origin := r.Header.Get("Origin"); origin != "" && origin != "http://"+r.Host {
			http.Error(w, "forbidden origin", http.StatusForbidden)
			return
		}
		if r.Header.Get("X-Session-Token") != sessionToken {
			http.Error(w, "unauthorized", http.StatusUnauthorized)
			return
		}
		next(w, r)
	}
}

// --- Networking adapter -----------------------------------------------

type probeRequest struct {
	URL       string `json:"url"`
	Method    string `json:"method"`
	TimeoutMs int    `json:"timeoutMs"`
}

type probeResult struct {
	Ok             bool   `json:"ok"`
	Status         int    `json:"status,omitempty"`
	FinalURL       string `json:"finalUrl,omitempty"`
	Redirected     bool   `json:"redirected,omitempty"`
	ResponseTimeMs int64  `json:"responseTimeMs"`
	TimedOut       bool   `json:"timedOut,omitempty"`
	Message        string `json:"message,omitempty"`
}

func handleProbe(w http.ResponseWriter, r *http.Request) {
	var req probeRequest
	if err := json.NewDecoder(io.LimitReader(r.Body, 4096)).Decode(&req); err != nil {
		http.Error(w, "bad request", http.StatusBadRequest)
		return
	}
	if req.Method != "HEAD" && req.Method != "GET" {
		http.Error(w, "method not allowed", http.StatusBadRequest)
		return
	}
	parsed, err := url.Parse(req.URL)
	if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") {
		http.Error(w, "unsupported scheme", http.StatusBadRequest)
		return
	}
	timeoutMs := req.TimeoutMs
	if timeoutMs <= 0 || timeoutMs > 30000 {
		timeoutMs = 10000
	}

	// Bounded server-side concurrency: block (briefly) rather than queue
	// unboundedly if already at the cap. A request already waiting more
	// than the probe's own timeout budget for a free slot gives up rather
	// than queuing forever.
	select {
	case probeSem <- struct{}{}:
		defer func() { <-probeSem }()
	case <-time.After(time.Duration(timeoutMs) * time.Millisecond):
		http.Error(w, "server busy, too many concurrent probes", http.StatusTooManyRequests)
		return
	}

	result := doProbe(parsed, req.Method, time.Duration(timeoutMs)*time.Millisecond)
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(result)
}

// Shared across every probe, not constructed per-call: a fresh http.Client
// (and therefore a fresh connection pool) per request was measured to cost
// real memory under load (50MB working set after just 20 requests in a
// short scan, vs a few MB idle) and throws away TCP/TLS connection reuse
// for the common case of repeated-same-host bookmarks. One shared
// Transport lets keep-alive actually work; only the per-call timeout
// still varies, via context rather than the client-level Timeout field.
var sharedTransport = &http.Transport{
	MaxIdleConns:        100,
	MaxIdleConnsPerHost: 10,
	IdleConnTimeout:     30 * time.Second,
	// Respects HTTP_PROXY/HTTPS_PROXY/NO_PROXY if the user has them set --
	// previously nil (Transport's zero value), which silently bypassed any
	// configured proxy/VPN-adjacent infrastructure entirely regardless of
	// system settings. Does NOT read Windows' system-level proxy settings
	// (WinINET/WinHTTP/PAC) -- Go's standard library has no built-in
	// support for those; only explicit environment variables are honored.
	// If stricter enforcement is required, configure HTTP_PROXY/HTTPS_PROXY
	// before launching this executable; there is no in-app setting for it
	// (deliberately -- see "Keep Simple Mode simple" and the general
	// instruction against adding configuration controls).
	Proxy: http.ProxyFromEnvironment,
	// See safeDialContext below.
	DialContext: safeDialContext,
}

// Swappable for tests -- production default is the real resolver. No real
// DNS lookup is needed to verify the refusal logic deterministically.
var lookupIPAddr = net.DefaultResolver.LookupIPAddr

// Swappable for tests, deliberately NOT called inline as
// http.ProxyFromEnvironment -- that function reads HTTP_PROXY/HTTPS_PROXY/
// NO_PROXY exactly once per process (internal sync.Once) and ignores any
// later change, which is correct and harmless for a real launch (the env
// is set before this exe starts) but makes it unsuitable to toggle inside
// a single test binary. Production default is the real one.
var proxyFunc = http.ProxyFromEnvironment

// safeDialContext is installed as sharedTransport.DialContext. A plain
// Transport resolves DNS as an internal, invisible step of dialing, AFTER
// any earlier hostname-TEXT check (isExcludedHost on the original URL,
// probeCheckRedirect on a redirect target) has already passed -- so a
// public-looking hostname that resolves to a private/internal address is
// never caught by either of those, and nothing stops the connection from
// completing. This closes that gap: resolve the hostname here, check
// EVERY returned address against the exact same exclusion policy, and
// only if ALL of them pass, connect directly to one of the validated IPs
// (never re-resolving the hostname a second time) -- so there is no
// window between "checked" and "connected" for DNS to hand back a
// different answer (the DNS-rebinding / time-of-check-to-time-of-use
// gap a plain Transport has no defense against at all). TLS
// certificate/hostname verification is unaffected: Go's Transport derives
// the TLS ServerName from the request's own URL/Host, not from whatever
// literal address string DialContext dials, so verification still runs
// against the real hostname regardless of which validated IP was used.
//
// Because this is installed on the Transport itself, it is the single
// enforcement point for the initial request, the HEAD->GET retry (a
// second, independent request through the same Transport), AND every
// redirect hop -- probeCheckRedirect's own text-based check still runs
// first for redirects as a fast-path/belt-and-suspenders layer, but this
// is the deeper check for whatever that text check could not know in
// advance.
//
// Proxy carve-out: if a proxy is configured (HTTP_PROXY/HTTPS_PROXY/
// NO_PROXY) for this specific host, this function defers to it entirely
// rather than resolving/validating anything itself. This is deliberate,
// not a loophole -- DialContext cannot reliably distinguish "dialing the
// user's own explicitly-configured proxy (commonly and legitimately a
// private address, e.g. a corporate proxy on the LAN)" from "dialing the
// real target" at this layer, and refusing to dial a private-address
// proxy would silently break the exact proxy configuration this change
// is meant to respect. The existing hostname-text checks (isExcludedHost)
// still apply to the original URL regardless of proxy configuration.
func safeDialContext(ctx context.Context, network, addr string) (net.Conn, error) {
	host, port, err := net.SplitHostPort(addr)
	if err != nil {
		return nil, err
	}

	if probeReq, perr := http.NewRequest("GET", fmt.Sprintf("http://%s/", host), nil); perr == nil {
		if proxyURL, _ := proxyFunc(probeReq); proxyURL != nil {
			var dialer net.Dialer
			return dialer.DialContext(ctx, network, addr)
		}
	}

	if isExcludedHost(host) {
		// Catches an IP literal already present in the address -- normally
		// already refused earlier (isExcludedHost on the original URL), but
		// kept here too so this function is correct and self-contained on
		// its own, independent of what already ran before it.
		return nil, fmt.Errorf("%s is a private/internal address, refused", host)
	}

	addrs, err := lookupIPAddr(ctx, host)
	if err != nil {
		return nil, err
	}
	if len(addrs) == 0 {
		return nil, fmt.Errorf("no addresses found for %s", host)
	}
	for _, a := range addrs {
		if isExcludedIP(a.IP) {
			return nil, fmt.Errorf("%s resolves to a private/internal address (%s), refused", host, a.IP.String())
		}
	}

	var dialer net.Dialer
	var lastErr error
	for _, a := range addrs {
		conn, dialErr := dialer.DialContext(ctx, network, net.JoinHostPort(a.IP.String(), port))
		if dialErr == nil {
			return conn, nil
		}
		lastErr = dialErr
	}
	return nil, lastErr
}

// probeCheckRedirect enforces the production redirect-safety rule (the
// 10-hop cap and the private/internal-address refusal below). Extracted to
// a named function rather than an inline closure solely so tests can build
// their own *http.Client with a mocked Transport while exercising this
// exact safety logic -- it is never duplicated or re-implemented for tests.
func probeCheckRedirect(req *http.Request, via []*http.Request) error {
	if len(via) >= 10 {
		return fmt.Errorf("stopped after 10 redirects")
	}
	// Unavoidable, justified duplication of the private/internal
	// address safety rule: this is the one thing JS literally
	// cannot see ahead of time (where a redirect lands), so it
	// must be checked here, at the point the redirect is actually
	// followed. The ORIGINAL url is still filtered by the JS
	// engine's isExcludedHost() before this endpoint is ever
	// called at all.
	if isExcludedHost(req.URL.Hostname()) {
		return fmt.Errorf("redirect target is a private/internal address, refused")
	}
	return nil
}

var sharedClient = &http.Client{
	Transport:     sharedTransport,
	CheckRedirect: probeCheckRedirect,
}

func doProbe(target *url.URL, method string, timeout time.Duration) probeResult {
	start := time.Now()
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, method, target.String(), nil)
	if err != nil {
		return probeResult{Ok: false, Message: err.Error(), ResponseTimeMs: time.Since(start).Milliseconds()}
	}
	resp, err := sharedClient.Do(req)
	elapsed := time.Since(start).Milliseconds()
	if err != nil {
		timedOut := errors.Is(err, context.DeadlineExceeded)
		if !timedOut {
			if ue, ok := err.(*url.Error); ok {
				timedOut = ue.Timeout()
			}
		}
		return probeResult{Ok: false, TimedOut: timedOut, Message: err.Error(), ResponseTimeMs: elapsed}
	}
	defer resp.Body.Close() // never read: matches the existing resp.body.cancel() behavior
	redirected := resp.Request.URL.String() != target.String()
	return probeResult{
		Ok:             true,
		Status:         resp.StatusCode,
		FinalURL:       resp.Request.URL.String(),
		Redirected:     redirected,
		ResponseTimeMs: elapsed,
	}
}

// isExcludedIP centralizes the loopback/private/link-local rule so both
// isExcludedHost (an IP literal written directly in a URL's hostname) and
// safeDialContext (whatever a hostname ACTUALLY resolves to) use the exact
// same check -- one source of truth, not two copies that could drift.
func isExcludedIP(ip net.IP) bool {
	if ip.IsLoopback() || ip.IsPrivate() || ip.IsLinkLocalUnicast() || ip.IsLinkLocalMulticast() {
		return true
	}
	// 100.64.0.0/10 -- RFC 6598 carrier-grade NAT space, also what
	// Tailscale/similar overlay networks commonly assign. None of the
	// net.IP helpers above cover it (found 2026-12-05): IsPrivate() is
	// RFC 1918 + RFC 4193 only. This project's own infrastructure uses a
	// Tailscale address in exactly this range, so this was a real gap,
	// not a theoretical one.
	if v4 := ip.To4(); v4 != nil && v4[0] == 100 && v4[1] >= 64 && v4[1] <= 127 {
		return true
	}
	return false
}

// isExcludedHost mirrors src/linktest.js's rule closely enough for this
// safety-only purpose (it does not need to be byte-identical — this side
// gets IPv6 private/link-local coverage for free via net.IP's own
// helpers, where the JS side needs its own explicit bracketed-literal
// handling, added 2026-12-05 alongside this file's CGNAT/Tailscale fix).
func isExcludedHost(host string) bool {
	h := strings.ToLower(host)
	if h == "" || h == "localhost" || strings.HasSuffix(h, ".localhost") {
		return true
	}
	if strings.HasSuffix(h, ".local") || strings.HasSuffix(h, ".internal") || strings.HasSuffix(h, ".lan") || strings.HasSuffix(h, ".home") {
		return true
	}
	if !strings.Contains(h, ".") && !strings.Contains(h, ":") {
		return true // bare hostnames ("router", "nas") are almost always internal
	}
	if ip := net.ParseIP(h); ip != nil {
		if isExcludedIP(ip) {
			return true
		}
	}
	return false
}

// --- Storage adapter ----------------------------------------------------
// One JSON file per store, matching src/storage.js's six IndexedDB object
// stores and their actual keyPaths — not just "results" as in the first
// prototype pass. autoIncrement stores (backups, reviewWorkspace) get a
// Go-side generated integer key when the frontend doesn't supply one,
// mirroring IndexedDB's own autoIncrement behavior closely enough for
// what the app actually uses (append + list + clear; neither store is
// ever read or deleted by individual key in the current UI).

type storeConfig struct {
	KeyField      string
	AutoIncrement bool
}

var storeConfigs = map[string]storeConfig{
	"results":            {KeyField: "url"},
	"flags":              {KeyField: "id"},
	"backups":            {KeyField: "backupId", AutoIncrement: true},
	"settings":           {KeyField: "key"},
	"reviewWorkspace":    {KeyField: "id", AutoIncrement: true},
	"manualVerification": {KeyField: "url"},
	"categoryAssignments": {KeyField: "id"},
}

func storePath(storeName string) (string, error) {
	if _, ok := storeConfigs[storeName]; !ok {
		return "", fmt.Errorf("unknown store")
	}
	return filepath.Join(dataDir, storeName+".json"), nil
}

// keyMatches compares a record's configured key field against a string key
// from the frontend, regardless of whether the stored value is a JSON
// string or number (autoIncrement keys arrive back from getAll() as
// numbers but are always compared against a string key from the caller).
func keyMatches(rec map[string]interface{}, keyField, key string) bool {
	v, ok := rec[keyField]
	if !ok {
		return false
	}
	switch t := v.(type) {
	case string:
		return t == key
	case float64:
		return fmt.Sprintf("%v", t) == key || fmt.Sprintf("%.0f", t) == key
	default:
		return false
	}
}

func loadStore(storeName string) ([]map[string]interface{}, error) {
	path, err := storePath(storeName)
	if err != nil {
		return nil, err
	}
	data, err := os.ReadFile(path)
	if os.IsNotExist(err) {
		return []map[string]interface{}{}, nil
	}
	if err != nil {
		return nil, err
	}
	var records []map[string]interface{}
	if err := json.Unmarshal(data, &records); err != nil {
		return nil, err
	}
	return records, nil
}

// In-memory cache + debounced disk flush, guarded by the existing storeMu.
//
// MEASURED, not assumed: the original code called loadStore()+saveStore()
// (read the ENTIRE file, re-marshal, rewrite the ENTIRE file) on every
// single handleStoragePut call. A scan persists one `results` record per
// completed probe via exactly this path. Isolated measurement (20 batches
// of 50 sequential /api/storage/put calls) showed per-call latency growing
// from ~19ms near 0 records to ~29-39ms by ~500-1000 records -- an O(n)
// cost paid on every one of up to several thousand calls during a single
// large scan, which compounds into the O(n^2) wall-clock blowup that made
// a 2,200-URL synthetic scan (each request itself resolving in tens of ms,
// confirmed separately via raw fetch() timing) run at ~6.8 results/sec
// instead of the ~90/sec that raw per-request latency alone would predict.
//
// Fix: writes update an in-memory copy immediately (O(1) amortized, no
// disk I/O in the request path) and mark the store dirty; a background
// loop flushes dirty stores to disk every 500ms. Durability window is
// bounded to that same ~500ms on an abrupt kill (Task Manager, power
// loss) -- explicitly accepted, since flushDirtyStores() also runs
// synchronously before shutdownAndExit()'s os.Exit(0), so both the
// explicit /api/exit path and the heartbeat-watchdog path still persist
// everything written up to that point. Bookmarks themselves are never at
// risk either way -- they live in the browser-exported file and the
// frontend's in-memory workingTree, never in one of these KV stores.
var (
	storeCache      = map[string][]map[string]interface{}{}
	storeCacheValid = map[string]bool{}
	storeDirty      = map[string]bool{}
)

const storageFlushInterval = 500 * time.Millisecond

// Caller must hold storeMu.
func getStoreRecordsLocked(storeName string) ([]map[string]interface{}, error) {
	if storeCacheValid[storeName] {
		return storeCache[storeName], nil
	}
	records, err := loadStore(storeName)
	if err != nil {
		return nil, err
	}
	storeCache[storeName] = records
	storeCacheValid[storeName] = true
	return records, nil
}

// Caller must hold storeMu. Call after mutating the slice returned by
// getStoreRecordsLocked (including after an append, which may return a new
// underlying array) so the cache and the dirty flag both see the update.
func setStoreRecordsLocked(storeName string, records []map[string]interface{}) {
	storeCache[storeName] = records
	storeCacheValid[storeName] = true
	storeDirty[storeName] = true
}

func storageFlushLoop() {
	for {
		time.Sleep(storageFlushInterval)
		flushDirtyStores()
	}
}

// Marshals every dirty store while holding storeMu (fast, pure in-memory
// work), then performs the actual disk writes AFTER releasing it, so a
// slow write never blocks concurrent /api/ requests (including further
// storage.put calls accumulating in the cache).
func flushDirtyStores() {
	type pending struct {
		name string
		data []byte
	}
	var toWrite []pending
	storeMu.Lock()
	for name, dirty := range storeDirty {
		if !dirty {
			continue
		}
		data, err := json.MarshalIndent(storeCache[name], "", "  ")
		if err != nil {
			log.Printf("storage flush: marshal %s failed: %v", name, err)
			continue
		}
		toWrite = append(toWrite, pending{name, data})
		storeDirty[name] = false
	}
	storeMu.Unlock()
	for _, p := range toWrite {
		path, err := storePath(p.name)
		if err != nil {
			continue
		}
		if err := os.WriteFile(path, p.data, 0600); err != nil {
			log.Printf("storage flush: write %s failed: %v", p.name, err)
			storeMu.Lock()
			storeDirty[p.name] = true // retry on the next tick
			storeMu.Unlock()
		}
	}
}

func handleStoragePut(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Store  string                 `json:"store"`
		Record map[string]interface{} `json:"record"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&req); err != nil {
		http.Error(w, "bad request", http.StatusBadRequest)
		return
	}
	cfg, ok := storeConfigs[req.Store]
	if !ok {
		http.Error(w, "unknown store", http.StatusBadRequest)
		return
	}
	storeMu.Lock()
	defer storeMu.Unlock()
	records, err := getStoreRecordsLocked(req.Store)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	if cfg.AutoIncrement {
		if _, has := req.Record[cfg.KeyField]; !has {
			maxKey := 0.0
			for _, rec := range records {
				if v, ok := rec[cfg.KeyField].(float64); ok && v > maxKey {
					maxKey = v
				}
			}
			req.Record[cfg.KeyField] = maxKey + 1
		}
	}
	keyStr := fmt.Sprintf("%v", req.Record[cfg.KeyField])
	replaced := false
	for i, rec := range records {
		if keyMatches(rec, cfg.KeyField, keyStr) {
			records[i] = req.Record
			replaced = true
			break
		}
	}
	if !replaced {
		records = append(records, req.Record)
	}
	setStoreRecordsLocked(req.Store, records)
	writeJSON(w, req.Record)
}

func handleStorageGet(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Store string `json:"store"`
		Key   string `json:"key"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 4096)).Decode(&req); err != nil {
		http.Error(w, "bad request", http.StatusBadRequest)
		return
	}
	cfg, ok := storeConfigs[req.Store]
	if !ok {
		http.Error(w, "unknown store", http.StatusBadRequest)
		return
	}
	storeMu.Lock()
	records, err := getStoreRecordsLocked(req.Store)
	storeMu.Unlock()
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	for _, rec := range records {
		if keyMatches(rec, cfg.KeyField, req.Key) {
			writeJSON(w, rec)
			return
		}
	}
	writeJSON(w, nil)
}

func handleStorageGetAll(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Store string `json:"store"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 4096)).Decode(&req); err != nil {
		http.Error(w, "bad request", http.StatusBadRequest)
		return
	}
	storeMu.Lock()
	records, err := getStoreRecordsLocked(req.Store)
	storeMu.Unlock()
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	writeJSON(w, records)
}

func handleStorageDelete(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Store string `json:"store"`
		Key   string `json:"key"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 4096)).Decode(&req); err != nil {
		http.Error(w, "bad request", http.StatusBadRequest)
		return
	}
	cfg, ok := storeConfigs[req.Store]
	if !ok {
		http.Error(w, "unknown store", http.StatusBadRequest)
		return
	}
	storeMu.Lock()
	defer storeMu.Unlock()
	records, err := getStoreRecordsLocked(req.Store)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	out := make([]map[string]interface{}, 0, len(records))
	for _, rec := range records {
		if !keyMatches(rec, cfg.KeyField, req.Key) {
			out = append(out, rec)
		}
	}
	setStoreRecordsLocked(req.Store, out)
	writeJSON(w, map[string]bool{"ok": true})
}

func handleStorageClear(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Store string `json:"store"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 4096)).Decode(&req); err != nil {
		http.Error(w, "bad request", http.StatusBadRequest)
		return
	}
	storeMu.Lock()
	defer storeMu.Unlock()
	setStoreRecordsLocked(req.Store, []map[string]interface{}{})
	writeJSON(w, map[string]bool{"ok": true})
}

func writeJSON(w http.ResponseWriter, v interface{}) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(v)
}

// --- Lifecycle: explicit exit + heartbeat watchdog ---------------------
// Never rely on tab-close alone (a system-browser tab gives no reliable
// close signal). The explicit button covers the deliberate case; the
// watchdog covers everything else (crash, sleep, just walking away).

func handleExit(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, map[string]bool{"ok": true})
	go shutdownAndExit()
}

func handleHeartbeat(w http.ResponseWriter, r *http.Request) {
	heartbeatMu.Lock()
	lastHeartbeat = time.Now()
	heartbeatMu.Unlock()
	writeJSON(w, map[string]bool{"ok": true})
}

func heartbeatWatchdog() {
	for {
		time.Sleep(3 * time.Second)
		heartbeatMu.Lock()
		gap := time.Since(lastHeartbeat)
		heartbeatMu.Unlock()
		if gap > heartbeatTimeout {
			log.Printf("no heartbeat for %s, shutting down", gap)
			shutdownAndExit()
			return
		}
	}
}

func shutdownAndExit() {
	time.Sleep(150 * time.Millisecond) // let the /api/exit response actually flush first
	flushDirtyStores()                 // guarantee durability (both exit paths: explicit /api/exit and the heartbeat watchdog) before the process ends
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	_ = srv.Shutdown(ctx)
	os.Exit(0)
}
