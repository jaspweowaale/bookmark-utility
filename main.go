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

//go:embed portable-ui src
var webFS embed.FS

var (
	sessionToken  string
	dataDir       string
	srv           *http.Server
	lastHeartbeat time.Time
	heartbeatMu   sync.Mutex
	storeMu       sync.Mutex
)

const heartbeatTimeout = 15 * time.Second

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
	result := doProbe(parsed, req.Method, time.Duration(timeoutMs)*time.Millisecond)
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(result)
}

func doProbe(target *url.URL, method string, timeout time.Duration) probeResult {
	start := time.Now()
	client := &http.Client{
		Timeout: timeout,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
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
		},
	}
	req, err := http.NewRequest(method, target.String(), nil)
	if err != nil {
		return probeResult{Ok: false, Message: err.Error(), ResponseTimeMs: time.Since(start).Milliseconds()}
	}
	resp, err := client.Do(req)
	elapsed := time.Since(start).Milliseconds()
	if err != nil {
		timedOut := false
		if ue, ok := err.(*url.Error); ok && ue.Timeout() {
			timedOut = true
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

// isExcludedHost mirrors src/linktest.js's rule closely enough for this
// safety-only purpose (it does not need to be byte-identical — Go's
// net.IP helpers additionally cover IPv6 private/link-local ranges that
// the JS version is documented as not covering).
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
		if ip.IsLoopback() || ip.IsPrivate() || ip.IsLinkLocalUnicast() || ip.IsLinkLocalMulticast() {
			return true
		}
	}
	return false
}

// --- Storage adapter ----------------------------------------------------
// Deliberately minimal for this prototype: one JSON file per store, keyed
// on "url" (the only key the prototype's app.js actually needs — see
// portable-ui/app.js, which only calls storage.results.*). Not a full
// re-implementation of every IndexedDB store's distinct keyPath; flagged
// as a known scope limit, not hidden.

var allowedStores = map[string]bool{
	"results": true, "flags": true, "backups": true,
	"settings": true, "reviewWorkspace": true, "manualVerification": true,
}

func storePath(storeName string) (string, error) {
	if !allowedStores[storeName] {
		return "", fmt.Errorf("unknown store")
	}
	return filepath.Join(dataDir, storeName+".json"), nil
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

func saveStore(storeName string, records []map[string]interface{}) error {
	path, err := storePath(storeName)
	if err != nil {
		return err
	}
	data, err := json.MarshalIndent(records, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(path, data, 0600)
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
	storeMu.Lock()
	defer storeMu.Unlock()
	records, err := loadStore(req.Store)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	key, _ := req.Record["url"].(string)
	replaced := false
	for i, rec := range records {
		if k, _ := rec["url"].(string); key != "" && k == key {
			records[i] = req.Record
			replaced = true
			break
		}
	}
	if !replaced {
		records = append(records, req.Record)
	}
	if err := saveStore(req.Store, records); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	writeJSON(w, map[string]bool{"ok": true})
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
	storeMu.Lock()
	records, err := loadStore(req.Store)
	storeMu.Unlock()
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	for _, rec := range records {
		if k, _ := rec["url"].(string); k == req.Key {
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
	records, err := loadStore(req.Store)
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
	storeMu.Lock()
	defer storeMu.Unlock()
	records, err := loadStore(req.Store)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	out := records[:0]
	for _, rec := range records {
		if k, _ := rec["url"].(string); k != req.Key {
			out = append(out, rec)
		}
	}
	if err := saveStore(req.Store, out); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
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
	if err := saveStore(req.Store, []map[string]interface{}{}); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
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
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	_ = srv.Shutdown(ctx)
	os.Exit(0)
}
