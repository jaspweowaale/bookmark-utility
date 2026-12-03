// Single source of truth for optional support links, shared by both the
// browser add-on and the portable UI. Add a verified PayPal link here when
// one exists — no other file needs to change.
export const DONATION_LINKS = {
  kofi: 'https://ko-fi.com/holisticdataprojects',
  paypal: null,
};

export function renderDonationFooter(container) {
  const links = [];
  if (DONATION_LINKS.kofi) {
    links.push(`<a href="${DONATION_LINKS.kofi}" target="_blank" rel="noopener noreferrer">Support on Ko-fi</a>`);
  }
  if (DONATION_LINKS.paypal) {
    links.push(`<a href="${DONATION_LINKS.paypal}" target="_blank" rel="noopener noreferrer">Support via PayPal</a>`);
  }
  if (links.length === 0) return;
  container.innerHTML = `<p class="donation-footer">Bookmark Utility is free and open-source. If it's useful to you: ${links.join(' &middot; ')}</p>`;
}
