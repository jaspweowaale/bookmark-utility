# Bookmark Utility v0.1.6 — Stage 2 Specification

Preserved verbatim (the implementation prompt supplied 2026-12-10) so the
detailed Stage 2 scope remains available across future CC sessions, not
just as a one-line roadmap title. Implementation status and deviations are
recorded in `CHANGELOG.md`'s Stage 2 entry and `HANDOVER_20261210.md`; this
file is the spec itself, not a status report — do not edit the body below
to reflect later decisions, add a dated addendum instead if something here
turns out to need correction.

---

# Bookmark Utility v0.1.6 — Stage 2: Interactive Groups and Bookmark Management

## Current state

- Project: N:\chromium-bookmark-manager
- Desktop environment verified.
- Handover checkpoint: f4d6c76.
- Stage 1 completed, 82/82 tests passed.
- Frog progress bar visually approved by the project owner.
- v0.1.5 published on Chrome Web Store.
- v0.1.6 remains under local development.

Read existing project instructions and relevant implementation files. Do not repeat desktop readiness verification. Account for the active shell when executing commands.

## Objective

Make bookmark statistics and groups interactive and actionable in both the extension and portable application.

Build a reusable group-management mechanism that future analytics, charts, maps and website classifications can use.

## 1. Interactive statistics

Make all four existing statistics clickable:

- Bookmarks — display all bookmarks.
- Folders — display selectable folders and their contents.
- Unique URLs — display distinct URL groups, with access to their underlying bookmark entries.
- Duplicate groups — display duplicate groups and their individual members.

Display the active group name, relevant counts and a clear return-to-all-bookmarks control.

Clicking a group must never itself modify bookmarks.

## 2. Shared group operations

Allow users to perform the following operations on an entire group or selected individual members:

- Select entire group.
- Select individual bookmarks.
- Clear selection.
- Copy URLs.
- Copy titles and URLs.
- Create a separate backup preserving folder hierarchy.
- Export selected bookmarks as HTML.
- Scan selected bookmarks.
- Move selected bookmarks into another folder where supported.
- Delete selected bookmarks in the extension.
- Reversibly exclude selected bookmarks in the portable application.

Reuse existing operation handlers and backup/export infrastructure wherever possible.

Use stable bookmark identifiers, not URLs, as individual selection keys.

## 3. Safety and usability

- Clearly distinguish group membership, visible bookmarks and selected bookmarks.
- Prevent hidden selections from causing unintended operations.
- Preserve mandatory deletion confirmations and automatic backups.
- Preserve portable non-destructive exclusion and export behaviour.
- Do not automatically remove duplicates or decide which copy to retain.
- Preserve existing sorting, filtering, manual overrides and folder hierarchy.
- Prevent conflicting operations during active scans.
- Preserve all existing network security and privacy protections.
- Maintain English/Vietnamese localization and light/dark compatibility.

## 4. Future analytics compatibility

The same group-management mechanism must be reusable for future:

- Domain extensions such as .com, .org, .vn and .co.uk.
- Registered domains and subdomains.
- Geographical country groups.
- Website activity categories.
- Scan status groups.
- Interactive pie charts and maps.
- Combined filters.

Do not implement these analytics features during Stage 2.

## 5. Testing and acceptance

Verify both distributions using the existing test infrastructure.

Test actual group navigation, counts, selections, duplicate handling, copy, backup, export, scanning, moving where supported, deletion safeguards and reversible portable exclusions.

Add targeted tests and run the full regression suite.

Capture real screenshots demonstrating the new functionality. Preserve them in the project's persistent screenshots directory.

## 6. Documentation and release preparation

Update the v0.1.6 changelog, release plan, project documentation and persistent memory.

Preserve this detailed Stage 2 specification in the project documentation so it remains available across future CC sessions.

Track the eventual GitHub push, extension and portable release packages, Holistic Data product-page updates, feature screenshots and release notes.

Commit verified changes locally.

## Scope restrictions

- No further frog redesign.
- No analytics charts, maps or website classification implementation.
- No unrelated refactoring or interface redesign.
- No new external services, software installations or dependencies without approval.
- No subagents or parallel agents.
- No changes to published v0.1.5.
- No GitHub push, public release, website deployment or Chrome Web Store submission.
- Preserve pre-existing untracked files.

Execute within the current CC session. Do not produce another planning-only response unless a material blocker requires a decision.

Stop after Stage 2 is implemented, tested, documented and locally committed.

Report implementation results, changed files, test evidence, screenshot paths, commit hash and any unresolved issues.
