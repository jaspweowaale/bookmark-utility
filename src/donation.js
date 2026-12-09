// Single source of truth for optional support links, shared by both the
// browser add-on and the portable UI. Add a verified PayPal link here when
// one exists — no other file needs to change.
import { i18n } from './i18n.js';

export const DONATION_LINKS = {
  kofi: 'https://ko-fi.com/holisticdataprojects',
  paypal: null,
};

// Re-call on every language change (same pattern as renderAbout) -- there
// is no live-patch path here.
export function renderDonationFooter(container) {
  const links = [];
  if (DONATION_LINKS.kofi) {
    links.push(`<a href="${DONATION_LINKS.kofi}" target="_blank" rel="noopener noreferrer">${i18n.t('supportKofi')}</a>`);
  }
  if (DONATION_LINKS.paypal) {
    links.push(`<a href="${DONATION_LINKS.paypal}" target="_blank" rel="noopener noreferrer">${i18n.t('supportPaypal')}</a>`);
  }
  if (links.length === 0) return;
  container.innerHTML = `<p class="donation-footer">${i18n.t('footer')} ${links.join(' &middot; ')}</p>`;
}
