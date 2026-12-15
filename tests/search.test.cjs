'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeText, digitsOnly, buildSearchEntry, matchesQuery, csvCell, tokenizeQuery } = require('../directory-core.js');

const record = {
  nameEn: 'ANA  HOLIDAYS', nameAr: 'آنا العطلات', code: 1004487, state: 'Maharashtra',
  cityNameEn: 'Bombay', cityNameAr: 'بومباي', mobileNo: '91-919818293401', email: 'holidaysana@gmail.com',
  address: 'BOMAN BEHRAM MARG, (BELASIS ROAD), MUMBAI, 400008',
  classificationInfo: { nameEn: 'Unclassified', nameAr: 'غير مصنف' }
};
const entry = buildSearchEntry(record, '');
const matches = query => matchesQuery(entry, query);

test('normalizeText folds case, accents, punctuation and whitespace', () => {
  assert.equal(normalizeText('  Café   Travels, PVT.  '), 'cafe travels pvt.');
  assert.equal(normalizeText('أَحْمَد'), 'احمد');
  assert.deepEqual(tokenizeQuery('  '), []);
});

test('empty query matches everything', () => {
  assert.ok(matches(''));
  assert.ok(matches('   '));
});

test('source double spaces do not break name searches', () => {
  assert.ok(matches('ana holidays'));
  assert.ok(matches('Ana Holidays'));
});

test('words match in any order and across fields', () => {
  assert.ok(matches('holidays mumbai'));
  assert.ok(matches('bombay ana'));
  assert.ok(matches('maharashtra unclassified'));
  assert.ok(!matches('holidays kerala'));
});

test('codes, emails and postcodes are searchable', () => {
  assert.ok(matches('1004487'));
  assert.ok(matches('holidaysana@gmail.com'));
  assert.ok(matches('gmail'));
  assert.ok(matches('400008'));
});

test('phone numbers match regardless of formatting', () => {
  assert.ok(matches('9818293401'));
  assert.ok(matches('+91 98182 93401'));
  assert.ok(matches('9191-9818-293401'));
  assert.ok(!matches('9999999999'));
});

test('Arabic search tolerates alef variants and diacritics', () => {
  assert.ok(matches('انا'));
  assert.ok(matches('العُطلات'));
  assert.ok(matches('بومباي'));
});

test('normalizeText folds Arabic-Indic digits, Persian digits and Persian letters', () => {
  // Arabic-Indic digits for 1004487 and extended (Persian) digits for 0123.
  assert.equal(normalizeText('١٠٠٤٤٨٧'), '1004487');
  assert.equal(normalizeText('۰۱۲۳'), '0123');
  assert.ok(matches('١٠٠٤٤٨٧'));
  // Persian yeh (U+06CC) and keh (U+06A9) match their Arabic counterparts (U+064A / U+0643).
  const arabicAli = String.fromCharCode(0x639, 0x644, 0x64a);
  const persianAli = String.fromCharCode(0x639, 0x644, 0x6cc);
  const arabicBook = String.fromCharCode(0x643, 0x62a, 0x627, 0x628);
  const persianBook = String.fromCharCode(0x6a9, 0x62a, 0x627, 0x628);
  const arabicEntry = buildSearchEntry({ ...record, nameAr: `${arabicAli} ${arabicBook}` }, '');
  assert.ok(matchesQuery(arabicEntry, persianAli));
  assert.ok(matchesQuery(arabicEntry, persianBook));
  assert.equal(normalizeText(persianAli), normalizeText(arabicAli));
});

test('nullish and non-string inputs are handled', () => {
  assert.equal(normalizeText(null), '');
  assert.equal(normalizeText(undefined), '');
  assert.deepEqual(tokenizeQuery(null), []);
  assert.deepEqual(tokenizeQuery(400008), ['400008']);
  assert.ok(matches(400008));
  assert.equal(digitsOnly(null), '');
});

test('buildSearchEntry includes the contact warning in the searchable text', () => {
  const warned = buildSearchEntry(record, 'unusualphrasemarker');
  assert.ok(matchesQuery(warned, 'unusualphrasemarker'));
  assert.ok(!matchesQuery(warned, 'absentphrasemarker'));
});

test('csvCell quotes values and neutralises formulas', () => {
  assert.equal(csvCell('a"b'), '"a""b"');
  assert.equal(csvCell('=SUM(A1)'), '"\'=SUM(A1)"');
  assert.equal(csvCell(' -1'), '"\' -1"');
  assert.equal(csvCell('@SUM(A1)'), '"\'@SUM(A1)"');
  assert.equal(csvCell('+2+2'), '"\'+2+2"');
  assert.equal(csvCell('\t=SUM(A1)'), '"\'\t=SUM(A1)"');
  assert.equal(csvCell('\r\n=SUM(A1)'), '"\'\r\n=SUM(A1)"');
  assert.equal(csvCell(null), '""');
  assert.equal(csvCell(42), '"42"');
});
