import { test, assert, assertEqual } from '../harness.js';
import { countryForUrl, geographyDistribution } from '../../src/geography.js';

test('countryForUrl: recognized ccTLD maps to its country', () => {
  const vn = countryForUrl('https://example.com.vn/');
  assertEqual(vn.code, 'VN');
  assertEqual(vn.name, 'Vietnam');
  const uk = countryForUrl('https://example.co.uk/');
  assertEqual(uk.code, 'GB');
});

test('countryForUrl: generic gTLDs are unassigned', () => {
  assertEqual(countryForUrl('https://example.com/'), null);
  assertEqual(countryForUrl('https://example.org/'), null);
});

test('countryForUrl: ccTLDs commonly used generically stay unassigned', () => {
  assertEqual(countryForUrl('https://example.io/'), null); // British Indian Ocean Territory, generic tech branding
  assertEqual(countryForUrl('https://example.me/'), null); // Montenegro, generic personal branding
});

test('countryForUrl: non-normal URLs (IP/private/unsupported scheme) are unassigned', () => {
  assertEqual(countryForUrl('http://192.168.1.1/'), null);
  assertEqual(countryForUrl('ftp://files.example.com/'), null);
});

test('countryForUrl: unrecognized ccTLD falls back to unassigned rather than guessing', () => {
  assertEqual(countryForUrl('https://example.xx/'), null);
});

test('geographyDistribution: buckets known countries separately from one unknown bucket', () => {
  const entries = [
    { id: '1', url: 'https://a.com.vn/' },
    { id: '2', url: 'https://b.com.vn/' },
    { id: '3', url: 'https://c.co.uk/' },
    { id: '4', url: 'https://d.com/' },
    { id: '5', url: 'https://e.io/' },
  ];
  const groups = geographyDistribution(entries);
  const byKey = Object.fromEntries(groups.map((g) => [g.key, g.count]));
  assertEqual(byKey['VN'], 2);
  assertEqual(byKey['GB'], 1);
  assertEqual(byKey['unknown'], 2);
  const vnGroup = groups.find((g) => g.key === 'VN');
  assertEqual(vnGroup.label, 'Vietnam');
});
