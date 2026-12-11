# Stage 5C — Final Design Corrections and Release Preparation

**Status: spec preserved verbatim for the record. See `CHANGELOG.md`
(1.0.2 section) for what was actually implemented, and `RELEASE_PLAN.md`
for current release status.**

This is the full specification given for the corrections pass that
followed Stage 5B's reskin (`STAGE5A_DESIGN_REQUIREMENTS.md` /
`design Ideas/stage5a-prototype.html`), triggered by the owner reporting
the portable interface still contained excessive information, redundant
controls, inline Analytics, and confusing scan instructions.

---

## 0. Preliminary check

First establish whether the running application is stale — verify the
actual executable against the latest committed source before making
corrections.

## 1. Simplify the interface

Make all displayed statistics clickable (Bookmarks, Folders, Working,
Confirmed Dead, Skipped, Unique URLs, Duplicate Groups, Extra Copies);
clicking opens the corresponding collection. Remove redundant filtering
checkboxes (Show Dead Links Only, Show Duplicates Only). Replace separate
group-selection checkboxes with the existing contextual group-selection
actions. Retain individual selection checkboxes. Clearly distinguish
filtering from selection — opening a group must never select or modify its
members. Show information once, not in multiple locations. Replace lengthy
paragraphs with contextual help/tooltips/confirmations. Retain sort
arrows; preserve colors/typography/spacing/folder nav/icon toolbar.
Confirmed-dead bookmarks must be clearly red. Simple Mode must prioritize
the bookmark list over controls/instructions.

## 2. Context-aware scanning

ONE primary Scan button whose label/scope auto-changes: "Scan All" (entire
collection) / "Scan Folder" (current folder + nested subfolders) / "Scan
Selected" (explicit selection, takes precedence) / "Scan Group" (other
active group). Search/status filters must never silently narrow Scan
All/Folder. Tooltip must show exact scope and count, updating immediately
on context change. ALL normal scans must do fresh checks regardless of
existing results (remove "Nothing to test — use Retest to force"). No
separate Retest button needed in Simple Mode. Retain specialized "Scan
Untested" and "Scan Failed" tools in Advanced Mode only. Preserve
results/manual verification/classifications until replaced. Preserve
dedup, concurrency limits, cancellation, private-network exclusions.

## 3. Scan progress

Retain the approved frog bar (already compliant from a prior session —
3-state: running/summary/hidden).

## 4. Separate Analytics completely

Must be an independent workspace via its own nav tab, NEVER inline below
the bookmark list in either mode. A separate HTML section alone does not
satisfy this requirement. Only the selected workspace should be visible.
Preserve existing sub-navigation (Overview/Domains/Geography/Categories).
Retain the existing Natural Earth map without further redesign resources.

## 5. Preserve the complete toolkit

All previously implemented capabilities (selection, copy, backup, export,
folder nav/rename/move, duplicates, manual verification, classification,
sorting/adjustable columns, full PSL, i18n, themes, deletion
confirmations/backups, portable non-destructive exclusions).

## 6. Targeted acceptance testing

Test BOTH actual distributions (not substitute servers/prototypes);
explicitly verify Analytics absence from the main workspace, repeated
scans without Retest, Scan All/Folder/Selected/Group correctness, no
hidden selections from context changes, clickable stats without redundant
checkboxes, scan completion/stop/cancel, copy/backup/export/deletion
protections. Run the full regression suite. Compare screenshots against
approved references, correct material deviations only (not minor cosmetic
ones).

## 7. Release preparation

Once acceptance passes: build the final v1.0.2 extension and optimized
portable packages; verify contents/versions/sizes/SHA-256 hashes;
smoke-test the actual release packages; capture updated website
screenshots; refresh CWS screenshots in light and dark using the ACTUAL
EXTENSION (not portable); prepare release notes; prepare updated Holistic
Data homepage/product-page content (CWS and portable download links);
prepare GitHub release assets and listing updates; check current CWS
status via the existing read-only method; update the changelog, release
plan, persistent memory, and the release checklist; preserve this
complete specification in project documentation; commit verified changes
locally.

## Execution rules

Use the current CC session and existing verified toolchains; identify the
active shell and use correct syntax; do not repeat completed
investigations or environment verification; no subagents, parallel
agents, unauthorized installs, new external services, or unnecessary
refactoring; no additional feature expansion; preserve existing untracked
design files and unrelated files. **No GitHub push, public release,
website deployment, or Chrome Web Store submission until explicitly
authorized.** Execute directly, ask questions only for material blockers;
stop with a concise release-readiness report covering: corrections
completed, actual test results, final commit hash, package paths/sizes/
hashes, screenshot locations, remaining issues/unverified functionality,
readiness for publication.
