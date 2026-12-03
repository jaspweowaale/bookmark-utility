# HTTP fixture tests

Validates `src/linktest.js` against real network behavior (redirects, timeouts,
HEAD/GET fallback) using a controlled Python stdlib HTTP server. No installs
required anywhere — only Python 3 (already on Bob's Mac) and a real Chromium
tab (Edge, already on Windows).

**Run this in a disposable browser profile only** (see `MANUAL_QA.md` for how
to launch one). This loads the real extension and grants it host permissions
for `http://*/*`.

## 1. Start the fixture server on Bob's Mac

```
ssh hermes "nohup python3 /Users/bob/mnt/claudecode/chromium-bookmark-manager/tests/fixtures/server.py 8899 > /tmp/bookmark-fixture.log 2>&1 & echo started pid $!"
```

Confirm it's listening:

```
ssh hermes "curl -sI http://127.0.0.1:8899/status/200 | head -1"
```

## 2. Load the extension and open the test page

1. `chrome://extensions` → Developer mode → Load unpacked →
   `N:\chromium-bookmark-manager` (in the disposable profile).
2. Open `chrome-extension://<extension-id>/tests/http-fixture.html` as a tab.
3. Base URL field should read `http://192.168.1.222:8899` (Bob's Mac LAN
   address) — change it if the fixture server is bound elsewhere.
4. Click **Run**. Grant the host-permission prompt if shown.
5. All rows should read PASS. Any FAIL shows the raw result JSON for
   diagnosis.

## 3. Stop the fixture server

Never leave it running after the test session:

```
ssh hermes "pkill -f 'tests/fixtures/server.py'"
```

Confirm it's gone:

```
ssh hermes "pgrep -fa 'tests/fixtures/server.py' || echo not running"
```

## What each route proves

| Route | Proves |
|---|---|
| `/status/200` | Plain working link resolves via HEAD alone |
| `/status/301`, `/status/302` | Redirects classified as "Redirected" |
| `/status/401`, `/403`, `/429`, `/500`, `/503` | Never auto-classified as confirmed-dead |
| `/status/404`, `/status/410` | Only finalized as broken after an explicit GET re-check |
| `/head-unsupported` | HEAD returning 405 correctly falls back to GET |
| `/redirect-loop` | Excess redirects surface as a connection failure, not a hang |
| `/slow/<ms>` | A request exceeding the configured timeout is classified as a connection failure with `timedOut: true` |
