// Popup shares the extension's persisted language preference (same
// IndexedDB origin as dashboard.js) -- no selector of its own, just reads
// what was last explicitly chosen (or the system default) and applies it to
// its own two static strings before paint.
import { i18n } from './src/i18n.js';
import { getSetting } from './src/storage.js';

async function applyLanguage() {
  const pref = await getSetting('language', 'system');
  i18n.setLanguage(pref);
  document.documentElement.lang = i18n.language;
  for (const el of document.querySelectorAll('[data-i18n]')) {
    el.textContent = i18n.t(el.dataset.i18n);
  }
}

applyLanguage();

document.getElementById('open').addEventListener('click', () => {
  chrome.tabs.create({ url: chrome.runtime.getURL('dashboard/dashboard.html') });
});
