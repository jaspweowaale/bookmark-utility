# Bookmark Utility v1.0.2 — Stage 4 Specification

Preserved verbatim (the implementation prompt supplied 2026-12-10), same
convention as `STAGE2_SPEC.md`/`STAGE3_SPEC.md` -- so the detailed Stage 4
scope remains available across future CC sessions. Implementation status,
deviations, and the map-dataset decision are recorded in `CHANGELOG.md`'s
Stage 4 entry and persistent memory; this file is the spec itself, not a
status report.

---

# Bookmark Utility v1.0.2 — Stage 4: Geographical and Website Activity Analytics

Project: N:\chromium-bookmark-manager

Checkpoint: e612933. Stages 1–3 complete. 109/109 unit tests passed. Desktop environment verified.

## Objective

Extend the existing Analytics view in both distributions with interactive geographical maps and website activity classification.

Reuse existing groups, analytics, charts and management operations.

## 1. Geographical map

Implement a locally bundled interactive world map supporting:

- Zoom in/out, pan and reset view.
- Country shading based on associated bookmark counts.
- Clickable countries and country-list entries.
- Country counts and percentages.
- Unknown/unassigned geographical group.
- Navigation into existing bookmark-management collections.

Use country-code domain associations as the initial geographical evidence.

Clearly label this as domain-country association, not verified business or server location.

Generic domains must remain geographically unassigned unless other reliable evidence exists.

Do not introduce external geolocation requests, remote map tiles, CDNs or paid services.

Evaluate existing locally bundled assets first. Request approval before introducing new dependencies or map datasets, and identify their licensing requirements.

## 2. Website activity classification

Implement a locally processed, deterministic classification mechanism.

Initial categories should include technology, news, shopping, education, entertainment, finance, travel, sports, government, social media, business and unclassified.

Use available bookmark titles, domains and URL information conservatively.

Support:

- Interactive category charts and lists.
- Category-to-bookmark-group navigation.
- Manual classification corrections.
- User-defined categories.
- Persistent manual assignments.
- An explicit unclassified category.

Do not invent classifications when evidence is insufficient. Manual assignments take precedence over automatic classification.

Do not fetch additional website content or use external AI services in this stage.

## 3. Integration and safety

Reuse existing selection, copy, backup, export, scan, move, delete and portable exclusion operations.

Support compatible combined filters.

Verify hidden-selection safety explicitly, including destructive operations after changing groups.

Preserve existing security, privacy, backup and confirmation protections.

Maintain English/Vietnamese localization and light/dark support.

## 4. Verification

Test both distributions using representative seeded data.

Verify map navigation, zoom, country association accuracy, unknown locations, category classification, manual corrections, persistence, group navigation and selection safety.

Run full regression tests and add targeted tests.

Capture real screenshots in screenshots/stage4-geography-categories/.

## 5. Documentation

Save this specification as STAGE4_SPEC.md before implementation.

Update changelog, release plan and persistent memory.

Retain final acceptance items for complete public suffix coverage, manual clipboard testing and selection safety.

Commit verified changes locally.

## Restrictions

- Use correct command syntax for the active shell.
- No repeated desktop verification.
- No subagents or parallel agents.
- No unauthorized dependencies or installations.
- No external services or telemetry.
- No unrelated redesign or refactoring.
- Preserve pre-existing untracked files.
- No GitHub push, release packaging, website deployment or Chrome Web Store submission.

Execute directly unless a material dependency, licensing or architectural blocker requires approval.

Stop after implementation, testing, documentation and local commit. Report results, decisions, limitations, test counts, screenshot paths and commit hash.

END OF STAGE 4 SPECIFICATION
