# Edge compatibility verification (2026-12-03)

## Result: compatible, both distribution options, verified live — not assumed

Real, branded Microsoft Edge (158.0.4370.45, the existing installation on
this machine, no install performed) was tested directly rather than
assumed to need manual-only testing just because no "Edge for Testing"
build exists. `tests/cft-driver.ps1`'s `Start-CftSession` gained an
optional `-BrowserPath` parameter (default unchanged — Chrome for Testing,
every existing call site unaffected) so the same disposable-profile/CDP
driver could be pointed at Edge instead of writing new test infrastructure.

**Browser extension**: `--load-extension` **works on real Edge**,
confirmed via `chrome.developerPrivate.getExtensionsInfo()` returning the
extension `ENABLED` — contradicting an earlier, never-directly-tested
assumption ("Branded Edge inherits the same Chromium-level restriction [as
branded Chrome]"). That assumption was wrong for this Edge build, not
re-confirmed. Dashboard loaded correctly (`mode: simple` on fresh load,
same as Chrome/CfT). Real `chrome.bookmarks.create()` and duplicate
detection both worked correctly against the real Edge bookmarks API.

**Portable utility**: works identically — it's just a web page over
`http://127.0.0.1:<port>/`, no `--load-extension` involved at all, so no
reason to expect otherwise, now confirmed rather than assumed. Real file
import (`DOM.setFileInputFiles`, same technique already fixed this
session) and a real scan both completed correctly.

## Real finding: Edge's `--no-first-run` does not suppress its bookmark-import-on-first-launch behavior

A brand-new Edge profile directory (`--user-data-dir` pointed at an empty
folder) came up showing **614 real bookmarks** — not empty, unlike every
Chrome/CfT disposable profile used throughout this project. Investigated
immediately rather than proceeding past it:

- This is Edge's own first-run "import favorites from your default
  browser" feature. It fired despite `--no-first-run` (that flag
  suppresses Chromium's generic first-run UI, not this Edge-specific
  import step).
- **Confirmed one-directional and non-persistent, not a safety violation**:
  directly inspected the real Chrome profile's `Bookmarks` file
  (`%LOCALAPPDATA%\Google\Chrome\User Data\Default\Bookmarks`) after the
  test — zero occurrences of the test artifacts created during this
  session (`EdgeTestFolderA`/`EdgeTestFolderB`/`edge-compat-test.example.com`),
  confirming the import is a one-time local copy *into* the new disposable
  Edge profile, never written back to the source. The disposable profile
  directory was deleted after the test (standard cleanup), removing the
  copy along with the two test bookmarks added during the check.
- A coincidental ~50-second gap between the real Chrome `Bookmarks` file's
  last-write-time and this test was investigated specifically (not
  dismissed) — ruled out as the cause, since the content-level check above
  is conclusive either way regardless of that timing coincidence.

**Consequence for any future Edge testing**: a "disposable" Edge profile is
disposable in the sense that matters (isolated, deleted after use, proven
not to write back) but is **not bookmark-empty** the way a fresh Chrome/CfT
profile is. Don't assert "0 bookmarks" on a fresh Edge profile; assert on
the specific test data added instead (as this session's checks already
did). No flag to suppress the import was identified or searched for beyond
`--no-first-run` (not needed for this verification; worth a quick search
before any repeat Edge session that specifically wants a bookmark-empty
starting state).

## What this does and doesn't change

- No code defects found on Edge. No product-code changes needed.
- `tests/cft-driver.ps1`'s new `-BrowserPath` parameter is the only lasting
  change, and it's backward-compatible (defaults to the existing CfT path).
- Brave/Vivaldi/Opera/Opera GX remain untested — not because they're
  assumed to need manual-only testing, but because installing them hasn't
  been authorized. When it is, try this same `-BrowserPath` approach first
  before assuming a manual-only flow is required, per this session's Edge
  result.
