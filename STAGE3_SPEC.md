# Bookmark Utility v1.0.2 — Stage 3 Specification

Preserved verbatim (the implementation prompt supplied 2026-12-10), same
convention as `STAGE2_SPEC.md` -- so the detailed Stage 3 scope remains
available across future CC sessions. Implementation status and deviations
are recorded in `CHANGELOG.md`'s Stage 3 entry and persistent memory; this
file is the spec itself, not a status report.

---

# Bookmark Utility v1.0.2 — Stage 3: Interactive Analytics

Project: N:\chromium-bookmark-manager

Checkpoint: 839b613. Stages 1 and 2 completed. Frog design approved. 87/87 tests passed. Desktop environment verified. v1.0.2 is the confirmed next release version.

## Objective

Create an interactive Analytics tab in both the extension and portable application, reusing the existing Stage 2 group-management infrastructure.

## Required analytics

Implement the following using actual bookmark data:

- Domain extension distribution (.com, .org, .vn, .co.uk, etc.).
- Registered domain distribution (google.com, github.com, etc.).
- Subdomain distribution.
- Most bookmarked domains.
- Bookmark health distribution.
- Duplicate distribution.
- Folder-size distribution.
- HTTP versus HTTPS distribution.

Handle multi-part public suffixes correctly. Distinguish bookmark counts, unique URLs and domain counts. Handle IP addresses, localhost, private addresses and unsupported schemes separately.

## Interactive functionality

Use pie/donut charts and bar charts as appropriate.

Every chart segment, bar and legend entry must be clickable and open its corresponding bookmark collection.

Reuse src/groups.js and existing Stage 2 operations: select group, copy, backup, export, scan, move, delete or reversible exclusion where supported.

Show active filters, collection counts and navigation back to Analytics. Allow combined filters using the existing filtering mechanism.

## Design

Professional, responsive interface with English/Vietnamese localization and light/dark support.

Prefer lightweight native SVG/CSS and existing dependencies. All chart assets and bookmark processing must remain local.

No external APIs, CDNs, telemetry or transmission of bookmark collections.

## Safety

Verify hidden selections cannot cause unintended destructive operations outside the displayed group. Correct and regression-test any confirmed defect.

Preserve existing backup, confirmation, network security and portable non-destructive protections.

Record manual clipboard verification as a final release acceptance item.

## Verification

Test both distributions with actual seeded bookmark data.

Verify chart counts, domain parsing, chart navigation, combined filters, selection safety and existing group operations.

Run the full regression suite and add targeted tests.

Capture real light/dark screenshots of analytics and chart-to-group navigation in the persistent project screenshots directory.

## Documentation and release

Save this complete specification as STAGE3_SPEC.md before implementation.

Update changelog, release plan and persistent memory to v1.0.2. Preserve historical version references and commits.

Maintain the final release checklist covering GitHub, extension and portable packages, Holistic Data website, screenshots, release notes and Chrome Web Store submission.

Commit verified changes locally.

## Restrictions

- No geographical map or website activity classification yet: these belong to Stage 4.
- No frog redesign or unrelated interface changes.
- No unnecessary refactoring.
- No new dependencies or software installations without approval.
- No subagents or parallel agents.
- No repeated desktop environment verification.
- Use correct syntax for the active shell.
- Preserve pre-existing untracked files.
- No GitHub push, public release, release packaging, website deployment or Chrome Web Store submission.

Execute directly. Do not request another planning approval unless a material blocker exists.

Stop after implementation, testing, documentation and local commit. Report test results, commit hash, screenshot locations, decisions and unresolved issues.

END OF STAGE 3 SPECIFICATION
