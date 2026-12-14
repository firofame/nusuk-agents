'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeText, buildSearchEntry, matchesQuery, csvCell, tokenizeQuery } = require('../directory-core.js');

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

test('csvCell quotes values and neutralises formulas', () => {
  assert.equal(csvCell('a"b'), '"a""b"');
  assert.equal(csvCell('=SUM(A1)'), '"\'=SUM(A1)"');
  assert.equal(csvCell(' -1'), '"\' -1"');
  assert.equal(csvCell(null), '""');
  assert.equal(csvCell(42), '"42"');
});
