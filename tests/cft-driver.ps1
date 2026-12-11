# Reusable Chrome for Testing + CDP driver for exercising the real
# chrome.bookmarks-backed extension (not just the pure-logic unit harness).
#
# WHY THIS EXISTS: branded Chrome/Edge (137+) silently ignore
# --load-extension when launched from a script — an upstream anti-abuse
# change, confirmed this session. Chrome for Testing (CfT), Google's own
# build for automation, still honors it. Install location expected:
#   $env:USERPROFILE\ChromeForTesting\chrome-win64\chrome.exe
#
# SAFETY: every function here requires an explicit -ProfileDir. Never pass
# a real Chrome/Edge profile directory. Each profile is a throwaway
# bookmark store — chrome.bookmarks.create/remove calls made against it
# can NEVER reach the user's real bookmarks, by construction (separate
# --user-data-dir = separate, isolated bookmark database).
#
# Dot-source this file, then use the functions below. Example:
#   . N:\chromium-bookmark-manager\tests\cft-driver.ps1
#   $session = Start-CftSession -ProfileDir 'C:\...\my-test-profile' -Port 9500 -ExtensionPath 'N:\chromium-bookmark-manager'
#   $extId = Get-ExtensionId -Session $session
#   Navigate-Cdp -Session $session -Url "chrome-extension://$extId/dashboard/dashboard.html"
#   Invoke-CdpEval -Session $session -Expression "document.title"
#   Stop-CftSession -Session $session

$script:CftPath = Join-Path $env:USERPROFILE 'ChromeForTesting\chrome-win64\chrome.exe'
$script:BkuExePath = 'N:\chromium-bookmark-manager\bookmarkutility.exe'

# SAFETY: the ONLY sanctioned way to launch the portable backend for
# testing. Always forces BKU_NO_AUTOOPEN=1 in the CHILD PROCESS's own
# environment block (not the shared $env: of the calling session, which
# would leak the setting into unrelated commands) — main.go checks this
# var before ever launching the system's default browser. An incident
# this session (an early ad-hoc Start-Process call that forgot the guard)
# is why this wrapper exists: that mistake is now structurally impossible
# to repeat, because no test code should ever call Start-Process on the
# exe directly again.
function Start-BkuBackend {
  param([string]$ExePath = $script:BkuExePath)
  $outLog = [System.IO.Path]::GetTempFileName()
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $ExePath
  $psi.UseShellExecute = $false
  $psi.RedirectStandardOutput = $true
  $psi.CreateNoWindow = $true
  $psi.EnvironmentVariables['BKU_NO_AUTOOPEN'] = '1'
  foreach ($key in [System.Environment]::GetEnvironmentVariables().Keys) {
    if (-not $psi.EnvironmentVariables.ContainsKey($key)) {
      $psi.EnvironmentVariables[$key] = [System.Environment]::GetEnvironmentVariable($key)
    }
  }
  $proc = [System.Diagnostics.Process]::Start($psi)
  Start-Sleep -Seconds 2
  $stdout = $proc.StandardOutput.ReadLineAsync()
  $firstLine = $null
  if ($stdout.Wait(3000)) { $firstLine = $stdout.Result }
  $port = $null
  if ($firstLine -match 'http://127\.0\.0\.1:(\d+)') { $port = $Matches[1] }
  return @{ Proc = $proc; Port = $port }
}

function Stop-BkuBackend {
  param([Parameter(Mandatory=$true)]$Backend)
  if ($Backend.Proc -and -not $Backend.Proc.HasExited) {
    Stop-Process -Id $Backend.Proc.Id -Force -ErrorAction SilentlyContinue
  }
}

function Start-CftSession {
  param(
    [Parameter(Mandatory=$true)][string]$ProfileDir,
    [Parameter(Mandatory=$true)][int]$Port,
    [string]$ExtensionPath = $null,
    [switch]$Headless,
    # Defaults to Chrome for Testing (the existing, verified path). Pass a
    # different Chromium-based browser's exe here to reuse this same
    # disposable-profile/CDP driver against it -- e.g. real Edge, to check
    # compatibility without assuming it needs a separate manual-only flow.
    [string]$BrowserPath = $script:CftPath,
    # Extra raw Chrome flags, e.g. @('--allow-file-access-from-files') --
    # needed to load tests/harness.html over file:// at all, since Chrome
    # treats each file:// resource as a distinct origin by default and
    # blocks the ES module script's own sub-imports as cross-origin
    # otherwise (confirmed: without this flag the module script never
    # executes -- a script-element 'error' event, no console/window error).
    [string[]]$ExtraArgs = @()
  )
  New-Item -ItemType Directory -Force -Path $ProfileDir | Out-Null
  $args = @('--disable-gpu','--no-first-run','--no-sandbox',"--user-data-dir=$ProfileDir","--remote-debugging-port=$Port") + $ExtraArgs
  if ($Headless) { $args = @('--headless=new') + $args }
  if ($ExtensionPath) { $args += "--load-extension=$ExtensionPath" }
  $args += 'about:blank'
  $outLog = [System.IO.Path]::GetTempFileName()
  $errLog = [System.IO.Path]::GetTempFileName()
  $proc = Start-Process -FilePath $BrowserPath -ArgumentList $args -PassThru -NoNewWindow -RedirectStandardOutput $outLog -RedirectStandardError $errLog
  Start-Sleep -Seconds 2
  return @{ Proc = $proc; Port = $Port; ProfileDir = $ProfileDir; ErrLog = $errLog }
}

function Stop-CftSession {
  param([Parameter(Mandatory=$true)]$Session)
  Stop-Process -Id $Session.Proc.Id -Force -ErrorAction SilentlyContinue
}

function Get-CdpPageTarget {
  param([Parameter(Mandatory=$true)]$Session)
  $targets = Invoke-RestMethod -Uri "http://127.0.0.1:$($Session.Port)/json" -TimeoutSec 8
  return $targets | Where-Object { $_.type -eq 'page' } | Select-Object -First 1
}

# Bounded, exception-safe: a native dialog (alert/confirm) blocking the
# renderer must never turn into a runaway retry loop. At most ~15s of
# wall-clock time, then returns $null rather than throwing or looping.
function Invoke-CdpRaw {
  param([Parameter(Mandatory=$true)][string]$WsUrl, [Parameter(Mandatory=$true)][string]$Method, $Params = @{})
  $ws = New-Object System.Net.WebSockets.ClientWebSocket
  $cts = New-Object System.Threading.CancellationTokenSource
  $cts.CancelAfter(15000)
  try {
    $ws.ConnectAsync([Uri]$WsUrl, $cts.Token).Wait()
    $msg = (@{ id = 1; method = $Method; params = $Params } | ConvertTo-Json -Compress -Depth 8)
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($msg)
    $ws.SendAsync([ArraySegment[byte]]::new($bytes), [System.Net.WebSockets.WebSocketMessageType]::Text, $true, $cts.Token).Wait()
    $buffer = New-Object byte[] 1048576
    $sb = New-Object System.Text.StringBuilder
    $iterations = 0
    do {
      $iterations++
      if ($iterations -gt 50) { return $null }
      $recvTask = $ws.ReceiveAsync([ArraySegment[byte]]::new($buffer), $cts.Token)
      $recvTask.Wait()
      $result = $recvTask.Result
      $sb.Append([System.Text.Encoding]::UTF8.GetString($buffer, 0, $result.Count)) | Out-Null
    } while (-not $result.EndOfMessage)
    return $sb.ToString() | ConvertFrom-Json
  } catch {
    return $null
  } finally {
    try { $ws.Dispose() } catch {}
  }
}

# Opens ONE persistent connection and sends Page.enable, then
# Page.handleJavaScriptDialog, in sequence on that same connection —
# domain-enablement state does not persist across separate WebSocket
# connections, so a one-shot Invoke-CdpRaw call for the dialog handler
# alone may be a no-op if Page was never enabled on that same socket.
function Dismiss-CdpDialogPersistent {
  param([Parameter(Mandatory=$true)]$Session)
  $target = Get-CdpPageTarget -Session $Session
  if (-not $target) { return "NO_TARGET" }
  $ws = New-Object System.Net.WebSockets.ClientWebSocket
  $cts = New-Object System.Threading.CancellationTokenSource
  $cts.CancelAfter(10000)
  try {
    $ws.ConnectAsync([Uri]$target.webSocketDebuggerUrl, $cts.Token).Wait()
    function Send($id, $method, $params) {
      $msg = (@{ id = $id; method = $method; params = $params } | ConvertTo-Json -Compress -Depth 8)
      $bytes = [System.Text.Encoding]::UTF8.GetBytes($msg)
      $ws.SendAsync([ArraySegment[byte]]::new($bytes), [System.Net.WebSockets.WebSocketMessageType]::Text, $true, $cts.Token).Wait()
    }
    function Recv() {
      $buffer = New-Object byte[] 65536
      $sb = New-Object System.Text.StringBuilder
      $i = 0
      do {
        $i++
        if ($i -gt 30) { return $null }
        $t = $ws.ReceiveAsync([ArraySegment[byte]]::new($buffer), $cts.Token)
        $t.Wait()
        $r = $t.Result
        $sb.Append([System.Text.Encoding]::UTF8.GetString($buffer, 0, $r.Count)) | Out-Null
      } while (-not $r.EndOfMessage)
      return $sb.ToString()
    }
    Send 1 'Page.enable' @{}
    $r1 = Recv
    Send 2 'Page.handleJavaScriptDialog' @{ accept = $true }
    $r2 = Recv
    return "enable=$r1 || dismiss=$r2"
  } catch {
    return "ERROR: $($_.Exception.Message)"
  } finally {
    try { $ws.Dispose() } catch {}
  }
}

# Sends Page.handleJavaScriptDialog(accept:true) — a no-op if no dialog is
# open, but dismisses one if it is. Call this after any action that might
# trigger alert()/confirm() (flagSelected/unflagSelected/removeSelected all
# call alert() on completion), before trying to evaluate anything else —
# otherwise the blocked renderer can stall subsequent calls.
function Dismiss-CdpDialog {
  param([Parameter(Mandatory=$true)]$Session)
  $target = Get-CdpPageTarget -Session $Session
  if (-not $target) { return }
  Invoke-CdpRaw -WsUrl $target.webSocketDebuggerUrl -Method 'Page.handleJavaScriptDialog' -Params @{ accept = $true } | Out-Null
}

function Navigate-Cdp {
  param([Parameter(Mandatory=$true)]$Session, [Parameter(Mandatory=$true)][string]$Url, [int]$WaitSeconds = 2)
  $target = Get-CdpPageTarget -Session $Session
  Invoke-CdpRaw -WsUrl $target.webSocketDebuggerUrl -Method 'Page.navigate' -Params @{ url = $Url } | Out-Null
  Start-Sleep -Seconds $WaitSeconds
}

function Invoke-CdpEval {
  param([Parameter(Mandatory=$true)]$Session, [Parameter(Mandatory=$true)][string]$Expression, [bool]$AwaitPromise = $true)
  $target = Get-CdpPageTarget -Session $Session
  if (-not $target) { return "NO_PAGE_TARGET" }
  $r = Invoke-CdpRaw -WsUrl $target.webSocketDebuggerUrl -Method 'Runtime.evaluate' -Params @{ expression = $Expression; returnByValue = $true; awaitPromise = $AwaitPromise }
  if (-not $r) { return "CDP_NO_RESPONSE_POSSIBLE_DIALOG_BLOCKING" }
  if ($r.result.exceptionDetails) { return "EVAL_EXCEPTION: $($r.result.exceptionDetails.exception.description)" }
  return $r.result.result.value
}

# Dispatches a REAL synthetic mouse click via the Input domain — unlike
# element.click() from JS, this carries genuine user-activation, which
# chrome.permissions.request() and similar gesture-gated APIs require.
function Invoke-CdpRealClick {
  param([Parameter(Mandatory=$true)]$Session, [Parameter(Mandatory=$true)][string]$Selector)
  $target = Get-CdpPageTarget -Session $Session
  $rectExpr = "(() => { const el = document.querySelector($(ConvertTo-Json $Selector)); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x + r.width/2, y: r.y + r.height/2 }; })()"
  $rectJson = Invoke-CdpRaw -WsUrl $target.webSocketDebuggerUrl -Method 'Runtime.evaluate' -Params @{ expression = $rectExpr; returnByValue = $true }
  $rect = $rectJson.result.result.value
  if (-not $rect) { return "ELEMENT_NOT_FOUND: $Selector" }
  Invoke-CdpRaw -WsUrl $target.webSocketDebuggerUrl -Method 'Input.dispatchMouseEvent' -Params @{ type = 'mousePressed'; x = $rect.x; y = $rect.y; button = 'left'; clickCount = 1 } | Out-Null
  Invoke-CdpRaw -WsUrl $target.webSocketDebuggerUrl -Method 'Input.dispatchMouseEvent' -Params @{ type = 'mouseReleased'; x = $rect.x; y = $rect.y; button = 'left'; clickCount = 1 } | Out-Null
  return "OK"
}

# Drives a REAL <input type="file"> via CDP's DOM.setFileInputFiles --
# this is the genuine browser-level file-selection primitive (what the OS
# file picker ultimately resolves to), not a JS-level workaround: a
# FileList is read-only from script, so there is no way to fake this via
# Runtime.evaluate. Fires the element's native "change" event exactly as
# a real user selection would, so production code's own event listener
# runs unmodified -- no app-side hook of any kind is added for this.
#
# Must run DOM.enable / DOM.getDocument / DOM.querySelector /
# DOM.setFileInputFiles on ONE persistent connection, same reason as
# Dismiss-CdpDialogPersistent above: domain-enablement and nodeIds do not
# carry over across separate WebSocket connections, and Invoke-CdpRaw
# always opens a fresh one per call. Confirmed by reproducing the failure
# first (DOM.querySelector returned "Could not find node with given id"
# when getDocument/querySelector were split across separate Invoke-CdpRaw
# calls) before writing it this way.
function Set-CdpFileInput {
  param([Parameter(Mandatory=$true)]$Session, [Parameter(Mandatory=$true)][string]$Selector, [Parameter(Mandatory=$true)][string]$FilePath)
  $target = Get-CdpPageTarget -Session $Session
  if (-not $target) { return "NO_PAGE_TARGET" }
  $ws = New-Object System.Net.WebSockets.ClientWebSocket
  $cts = New-Object System.Threading.CancellationTokenSource
  $cts.CancelAfter(15000)
  try {
    $ws.ConnectAsync([Uri]$target.webSocketDebuggerUrl, $cts.Token).Wait()
    $nextId = 1
    function Send($method, $params) {
      $script:msgId = $nextId
      $msg = (@{ id = $nextId; method = $method; params = $params } | ConvertTo-Json -Compress -Depth 8)
      $bytes = [System.Text.Encoding]::UTF8.GetBytes($msg)
      $ws.SendAsync([ArraySegment[byte]]::new($bytes), [System.Net.WebSockets.WebSocketMessageType]::Text, $true, $cts.Token).Wait()
      $nextId++
    }
    function Recv() {
      $buffer = New-Object byte[] 1048576
      $sb = New-Object System.Text.StringBuilder
      $i = 0
      # Cap raised from 30 to 300 (max ~300MB) -- a page that has already
      # rendered a large real-world results table (thousands of rows) by
      # the time a SECOND DOM.getDocument depth=-1 is issued in the same
      # session produces a response large enough to exceed the original
      # 30-iteration cap, surfacing as a false NO_DOCUMENT (depth=1 was
      # tried as a fix and made it worse -- it under-serializes and
      # querySelector then fails to resolve even a shallow element).
      do {
        $i++
        if ($i -gt 300) { return $null }
        $t = $ws.ReceiveAsync([ArraySegment[byte]]::new($buffer), $cts.Token)
        $t.Wait()
        $r = $t.Result
        $sb.Append([System.Text.Encoding]::UTF8.GetString($buffer, 0, $r.Count)) | Out-Null
      } while (-not $r.EndOfMessage)
      return $sb.ToString() | ConvertFrom-Json
    }
    Send 'DOM.enable' @{}
    Recv | Out-Null
    Send 'DOM.getDocument' @{ depth = -1 }
    $doc = Recv
    if (-not $doc.result.root.nodeId) { return "NO_DOCUMENT" }
    Send 'DOM.querySelector' @{ nodeId = $doc.result.root.nodeId; selector = $Selector }
    $q = Recv
    if (-not $q.result -or -not $q.result.nodeId) { return "ELEMENT_NOT_FOUND: $Selector ($($q.error.message))" }
    Send 'DOM.setFileInputFiles' @{ files = @($FilePath); nodeId = $q.result.nodeId }
    $set = Recv
    if ($set.error) { return "ERROR: $($set.error.message)" }
    return "OK"
  } finally {
    try { $ws.Dispose() } catch {}
  }
}

# Captures a PNG screenshot of the current page via CDP Page.captureScreenshot
# and writes it to -OutPath. Returns the resolved path, or $null on failure.
function Capture-CdpScreenshot {
  param([Parameter(Mandatory=$true)]$Session, [Parameter(Mandatory=$true)][string]$OutPath)
  $target = Get-CdpPageTarget -Session $Session
  if (-not $target) { return $null }
  $r = Invoke-CdpRaw -WsUrl $target.webSocketDebuggerUrl -Method 'Page.captureScreenshot' -Params @{ format = 'png' }
  if (-not $r -or -not $r.result.data) { return $null }
  [System.IO.File]::WriteAllBytes($OutPath, [Convert]::FromBase64String($r.result.data))
  return $OutPath
}

function Get-ExtensionId {
  param([Parameter(Mandatory=$true)]$Session, [string]$ExpectedName = 'Bookmark Utility')
  Navigate-Cdp -Session $Session -Url 'chrome://extensions/' -WaitSeconds 3
  $expr = "new Promise((resolve) => chrome.developerPrivate.getExtensionsInfo((list) => resolve(JSON.stringify(list.map(e => ({name: e.name, id: e.id, state: e.state}))))))"
  $json = Invoke-CdpEval -Session $Session -Expression $expr
  $list = $json | ConvertFrom-Json
  $match = $list | Where-Object { $_.name -eq $ExpectedName }
  if (-not $match) { return $null }
  return $match.id
}
