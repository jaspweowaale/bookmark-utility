import { test, assert, assertEqual } from '../harness.js';
import { createI18n, resolveLanguage, __dictionaries } from '../../src/i18n.js';

test('i18n: en and vi dictionaries carry the exact same key set', () => {
  assertEqual(Object.keys(__dictionaries.en).sort(), Object.keys(__dictionaries.vi).sort());
});

test('i18n: every key has matching {placeholder} names in both languages', () => {
  const placeholders = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
  for (const key of Object.keys(__dictionaries.en)) {
    assertEqual(placeholders(__dictionaries.en[key]), placeholders(__dictionaries.vi[key]), key);
  }
});

test('i18n: resolveLanguage maps system locales, explicit choice overrides detection', () => {
  assertEqual(resolveLanguage('system', ['vi-VN']), 'vi');
  assertEqual(resolveLanguage('system', ['fr-FR']), 'en');
  assertEqual(resolveLanguage('en', ['vi-VN']), 'en');
  assertEqual(resolveLanguage('vi', ['en-US']), 'vi');
});

test('i18n: t() interpolates params, falls back to the key itself when missing, and switches language', () => {
  const i = createI18n('vi');
  assertEqual(i.t('selected', { n: 3 }), 'Đã chọn 3 mục');
  assertEqual(i.t('this-key-does-not-exist'), 'this-key-does-not-exist');
  // Never innerHTML -- interpolated values are returned as plain text,
  // untouched, exactly like the raw data passed in.
  assertEqual(i.t('keep', { item: '<img>' }), 'Giữ — <img>');
  i.setLanguage('en');
  assertEqual(i.t('save'), 'Save');
});

test('i18n: collator sorts Vietnamese letters in locale order', () => {
  const i = createI18n('vi');
  assert(i.collator().compare('D', 'Đ') < 0);
});

test('i18n: missing vi translation falls back to English, not the raw key', () => {
  // Every real key is translated (verified by the key-parity test above);
  // this exercises the fallback path itself using a key deliberately
  // absent from both dictionaries only in the vi half, simulated via a
  // temporary deletion so the fallback -- not a parity gap -- is what's
  // under test.
  const originalVi = __dictionaries.vi.save;
  delete __dictionaries.vi.save;
  try {
    const i = createI18n('vi');
    assertEqual(i.t('save'), __dictionaries.en.save);
  } finally {
    __dictionaries.vi.save = originalVi;
  }
});
