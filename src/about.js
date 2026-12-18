// About dialog content, shared by both distributions (extension + portable).
// Reuses the SAME Ko-fi link as the footer (src/donation.js) -- one
// destination, never duplicated. Renders static text and plain outbound
// links only: no payment integration, no tracking, no analytics. The
// dialog itself is only ever opened by an explicit user click on the
// caller's own "About" button -- never shown automatically.
import { DONATION_LINKS } from './donation.js';
import { i18n } from './i18n.js';

export const APP_VERSION = '1.0.3';
export const PUBLISHER = 'Holistic Data';
export const WEBSITE_URL = 'https://holisticdata.com';
export const LICENSE_NAME = 'MIT';

// dialogEl must be a <dialog> element -- this function owns its full
// content AND its own close button; callers are only responsible for
// opening it (dialogEl.showModal()) from their own trigger button. Re-call
// on every language change (same pattern as the rest of the app's
// re-render-on-change convention) -- there is no live-patch path here.
const UPDATE_CHECK_REPO = 'jaspweowaale/bookmark-utility';

// Numeric dot-separated versions only ("X.Y.Z"); a missing/non-numeric
// segment counts as 0. Shared with the other Frog Utilities apps' Go-side
// compareSemver, re-implemented here since this module has no Go backend
// dependency in the extension distribution.
function compareSemver(a, b) {
  const pa = a.split('.'), pb = b.split('.');
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const na = parseInt(pa[i], 10) || 0;
    const nb = parseInt(pb[i], 10) || 0;
    if (na !== nb) return na < nb ? -1 : 1;
  }
  return 0;
}

// dialogEl must be a <dialog> element -- this function owns its full
// content AND its own close button; callers are only responsible for
// opening it (dialogEl.showModal()) from their own trigger button. Re-call
// on every language change (same pattern as the rest of the app's
// re-render-on-change convention) -- there is no live-patch path here.
export function renderAbout(dialogEl, { logoSrc } = {}) {
  dialogEl.innerHTML = `
    <div class="about-content">
      ${logoSrc ? `<img src="${logoSrc}" alt="" class="about-logo" width="48" height="48">` : ''}
      <h2>Bookmark Utility</h2>
      <p class="about-version">${i18n.t('version', { version: APP_VERSION })}</p>
      <p>${i18n.t('by', { publisher: PUBLISHER })} &mdash; <a href="${WEBSITE_URL}" target="_blank" rel="noopener noreferrer">holisticdata.com</a></p>
      <p>${i18n.t('license')}</p>
      <p>${i18n.t('privacy')}</p>
      <p class="about-update"><a href="#" class="about-update-check">Check for Updates</a> <span class="about-update-result"></span></p>
      ${DONATION_LINKS.kofi ? `<p class="about-donate"><a href="${DONATION_LINKS.kofi}" target="_blank" rel="noopener noreferrer" class="donate-button">${i18n.t('supportProject')}</a></p>` : ''}
      <button type="button" class="about-close">${i18n.t('close')}</button>
    </div>
  `;
  dialogEl.querySelector('.about-close').addEventListener('click', () => dialogEl.close());

  // User-triggered only -- no automatic/background check, matching this
  // app's own "fully local, no telemetry" privacy claim.
  const resultEl = dialogEl.querySelector('.about-update-result');
  dialogEl.querySelector('.about-update-check').addEventListener('click', async (e) => {
    e.preventDefault();
    resultEl.textContent = 'Checking…';
    try {
      const r = await fetch(`https://api.github.com/repos/${UPDATE_CHECK_REPO}/releases/latest`);
      if (!r.ok) { resultEl.textContent = `Could not check: HTTP ${r.status}`; return; }
      const rel = await r.json();
      const latest = (rel.tag_name || '').replace(/^v/, '');
      if (!latest) { resultEl.textContent = 'Could not check: no release found'; return; }
      if (compareSemver(APP_VERSION, latest) < 0) {
        resultEl.innerHTML = '';
        const link = document.createElement('a');
        link.href = rel.html_url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = `Update available: v${latest}`;
        resultEl.appendChild(link);
      } else {
        resultEl.textContent = 'Up to date';
      }
    } catch (err) {
      resultEl.textContent = 'Could not check: ' + err.message;
    }
  });
}
