// About dialog content, shared by both distributions (extension + portable).
// Reuses the SAME Ko-fi link as the footer (src/donation.js) -- one
// destination, never duplicated. Renders static text and plain outbound
// links only: no payment integration, no tracking, no analytics. The
// dialog itself is only ever opened by an explicit user click on the
// caller's own "About" button -- never shown automatically.
import { DONATION_LINKS } from './donation.js';

export const APP_VERSION = '0.1.4';
export const PUBLISHER = 'Holistic Data';
export const WEBSITE_URL = 'https://holisticdata.com';
export const LICENSE_NAME = 'MIT';

// dialogEl must be a <dialog> element -- this function owns its full
// content AND its own close button; callers are only responsible for
// opening it (dialogEl.showModal()) from their own trigger button.
export function renderAbout(dialogEl, { logoSrc } = {}) {
  dialogEl.innerHTML = `
    <div class="about-content">
      ${logoSrc ? `<img src="${logoSrc}" alt="" class="about-logo" width="48" height="48">` : ''}
      <h2>Bookmark Utility</h2>
      <p class="about-version">Version ${APP_VERSION}</p>
      <p>By ${PUBLISHER} &mdash; <a href="${WEBSITE_URL}" target="_blank" rel="noopener noreferrer">holisticdata.com</a></p>
      <p>License: ${LICENSE_NAME} (see LICENSE in this package)</p>
      <p>Privacy: fully local, no telemetry or analytics &mdash; nothing is sent anywhere except the link-testing requests you start yourself. See PRIVACY_POLICY.md in this package.</p>
      ${DONATION_LINKS.kofi ? `<p class="about-donate"><a href="${DONATION_LINKS.kofi}" target="_blank" rel="noopener noreferrer" class="donate-button">Support this project on Ko-fi</a></p>` : ''}
      <button type="button" class="about-close">Close</button>
    </div>
  `;
  dialogEl.querySelector('.about-close').addEventListener('click', () => dialogEl.close());
}
