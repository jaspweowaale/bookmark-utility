# Bookmark Utility on holisticdata.com — proposal (not deployed)

Research performed by reading the actual site source at `N:\HolisticData\site\`
(same machine, no SSH needed — this is where the live site's content is staged/
synced from) and relevant memory files. Nothing below has been deployed, pushed,
or applied to the live site. Existing memory may be stale; this document was
checked directly against the current `N:\HolisticData\site\` source.

## 1. Current site structure — what was actually found

**Stack:** plain hand-written HTML/CSS, zero build step, zero JS framework —
matches this project's own conventions exactly. One shared stylesheet
(`/assets/css/styles.css`), one blocking script (`/assets/js/theme.js`, kept
external specifically so CSP can stay `script-src 'self'` with no inline
allowance). No templating engine; every page is a standalone `.html` file with
duplicated header/footer markup (confirmed identical across `index.html`,
`device-ownership.html`, `device-independence.html`, `get-involved.html`,
`device-index.html`).

**Routing:** nginx `location / { try_files $uri $uri/ =404; }` on Hetzner
(`89.167.52.219`). Flat files like `device-ownership.html` need **no new nginx
block**. Extensionless routes like `/get-involved` **do** need a dedicated
`location = /get-involved { try_files /get-involved.html =404; }` block — this
precedent already exists and is proven, but every existing page is a **flat
file at the site root**; there is no existing subdirectory route anywhere
(`/utilities/bookmark/` would be the first).

**Nav pattern for secondary pages:** each non-homepage page carries its own
`<nav class="site-nav">` with the current page's link marked
`aria-current="page"`, a small, curated subset of links (not every homepage
section) — e.g. `device-ownership.html`'s nav is just About / UALC / Device
Ownership (current) / Get Involved / Contact. New pages are **not** added to
the homepage's top-level nav automatically; `device-independence.html` was
deliberately launched linked only from a `.callout` under `#projects`, "per
instruction," not from top nav.

**Shipped-software precedent already exists:** the homepage `#projects`
section uses a `.project-card` (with `.status-badge`, `.facts` definition
list, a `.callout` "Scope, stated honestly" box, and a `Repository` fact
linking GitHub) for real, available software — Faikout Configuration Manager
is marked `status-badge: Available — v0.1.0` with exactly this structure.
Bookmark Utility fits this exact precedent once it's ready to list on the
homepage.

**Footer (byte-identical on every page):** ends with
`<p class="footer-legal muted">No advertising, no analytics, no third-party
resources on this page.</p>` — a hard constraint for any new page. The footer
nav **already contains** `<a href="https://ko-fi.com/holisticdataprojects"
target="_blank" rel="noopener noreferrer">Support Holistic Data Projects</a>`
— confirms the `holisticdataprojects` Ko-fi handle given this session is
already the live, correct one (a 2026-11-09 memory's older `jasperwaale`
handle was superseded by an 2026-11-11 migration memory — both are consistent
with what's actually live, no real conflict).

**CSP:** inline JSON-LD on the homepage is allowed via a pinned `sha256` hash,
not `'unsafe-inline'` — any new inline script/style on a new page would need
the same treatment (or, simpler, avoid inline `<script>`/`<style>` entirely,
which every secondary page already does).

## 2. Proposed structure

Given the "no subdirectory route exists yet" finding above, **two viable
options**, both compatible with existing conventions:

- **Option 1 (recommended, lowest new-infrastructure risk):** flat files
  `utilities.html` and `utilities-bookmark.html` at the site root — zero new
  nginx blocks, matches 100% of existing pages exactly.
- **Option 2 (matches the requested URLs literally):** `/utilities/` and
  `/utilities/bookmark/` as real directories, each with its own `index.html` —
  this is the first subdirectory route on the site and needs new nginx
  `location` blocks (one per directory, or a single `location ^~ /utilities/`
  prefix block). Not hard, just new — flagged as a decision, not assumed.

Either way, the page(s) reuse the secondary-page skeleton exactly: same
`<head>` boilerplate, same header/nav (own nav, bookmark-utility entry marked
`aria-current="page"`, small curated link set), `.band`/`.hero`/`.callout`/
`.facts` components from the existing stylesheet, same footer untouched.

## 3. Proposed content (per the user's spec)

A single `utilities-bookmark.html` page (Option 1) with these sections, all
using existing CSS classes:

- **Hero:** "Bookmark Utility" + one-line pitch + two primary buttons:
  "Download Portable Utility" and "Install Browser Add-on" (`.btn .btn-primary`
  / `.btn`, matching the homepage hero's existing button pattern).
- **`.band`: What it does** — plain-language description (duplicate detection,
  dead-link scanning, Simple/Advanced modes), reusing `.facts` for a quick
  spec table (platforms, license, permissions).
- **`.band .band-alt`: Two ways to get it** — a two-column layout (new minor
  CSS, see open questions) explaining Portable vs Add-on, each with its own
  download/install link and a one-line "how this works" note.
- **`.callout`: Scope, stated honestly** — matching the existing pattern used
  on every other project card: what's verified vs. what isn't yet (currently:
  unit-tested logic, partial live-extension verification — see the project's
  own `MANUAL_QA.md`/plan doc for exact current status, do not overstate).
- **Documentation and help** — link(s) to the GitHub repo's README/CHANGELOG
  once public.
- **Privacy policy** — short, inline, matching the site's own existing
  "no tracking, no analytics" voice: local-only processing, no bookmark data
  ever leaves the user's machine, no telemetry, donation links open only on
  explicit click (per this session's other constraints).
- **Release history** — link to GitHub Releases (per the approved plan) once
  published; placeholder text until then.
- **Security reporting** — placeholder contact method (the main site's own
  `#contact` section already states "no MX on this domain" and that contact
  channels aren't live yet — this page should not promise more than the rest
  of the site does; needs the same decision the homepage is already waiting
  on).
- **Support section:** `.callout` with both Ko-fi
  (`https://ko-fi.com/holisticdataprojects`, already the site's live link)
  and PayPal (**not yet verified anywhere in this project's memory or
  documentation — left as an explicit "pending" placeholder, not invented**,
  per instruction).

## 4. Constraints preserved

- Zero third-party resources, zero analytics, zero advertising — matches the
  rest of the site exactly; the new page adds no external `<script>`/`<link>`/
  tracking pixel of any kind. Ko-fi/PayPal are plain outbound `<a>` links,
  opened only on click, never fetched/embedded.
- No bookmark processing happens on this page — it is purely a download/
  information page, consistent with "The website is informational... It must
  not process users' bookmarks" from the brief. Nothing on this page touches
  `fetch()`, `chrome.*`, or any bookmark data.
- Footer's existing privacy claim remains true without modification.

## 5. Open questions / decisions needed

1. **Flat files vs. real `/utilities/.../` directories** (section 2) — the
   literal requested URLs need new nginx routing that doesn't exist yet;
   flat files get the same content live with zero infrastructure change.
   Which do you want?
2. **Where should "Bookmark Utility" be linked from on the homepage?**
   Existing precedent is a `.project-card` once shipped (like Faikout) and/or
   a `.callout` teaser (like Device Independence) before that — not added to
   top nav automatically.
3. **New CSS needed for a two-column "Portable vs. Add-on" layout** — every
   other secondary page reused 100% existing CSS with zero additions; this
   specific layout doesn't have an exact existing precedent, so it would be a
   small, genuinely new rule (not a violation of "reuse existing conventions,"
   just flagging it isn't a copy-paste of something already there).
4. **Security-reporting contact** — the whole site currently has no working
   contact channel (no MX on the domain, `#contact` says channels come later).
   Does Bookmark Utility's security-reporting line wait for that site-wide
   decision, or get its own (e.g. a GitHub Security Advisory link instead of
   an email address)?
5. **PayPal** — genuinely outstanding; nothing found in memory or project
   docs. Needs the user to supply a real, verified link before this section
   can be finished.

Nothing in this document has been applied to `N:\HolisticData\site\` or
deployed. It's a proposal for review.
