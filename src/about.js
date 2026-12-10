// About dialog content, shared by both distributions (extension + portable).
// Reuses the SAME Ko-fi link as the footer (src/donation.js) -- one
// destination, never duplicated. Renders static text and plain outbound
// links only: no payment integration, no tracking, no analytics. The
// dialog itself is only ever opened by an explicit user click on the
// caller's own "About" button -- never shown automatically.
import { DONATION_LINKS } from './donation.js';
import { i18n } from './i18n.js';

export const APP_VERSION = '1.0.2';
export const PUBLISHER = 'Holistic Data';
export const WEBSITE_URL = 'https://holisticdata.com';
export const LICENSE_NAME = 'MIT';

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
      ${DONATION_LINKS.kofi ? `<p class="about-donate"><a href="${DONATION_LINKS.kofi}" target="_blank" rel="noopener noreferrer" class="donate-button">${i18n.t('supportProject')}</a></p>` : ''}
      <button type="button" class="about-close">${i18n.t('close')}</button>
    </div>
  `;
  dialogEl.querySelector('.about-close').addEventListener('click', () => dialogEl.close());
}
