'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { validateData } = require('../directory-core.js');

const data = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data.json'), 'utf8'));
const clone = () => structuredClone(data);

test('published data.json passes the same validation the site runs', () => {
  assert.equal(validateData(data), true);
});

test('every record is an Indian (countryId 91) record with the expected fields', () => {
  const keys = ['address', 'cid', 'cityNameAr', 'cityNameEn', 'classificationInfo', 'code', 'countryId',
    'email', 'id', 'mobileNo', 'nameAr', 'nameEn', 'state'];
  assert.equal(data.countryId, 91);
  for (const record of data.records) {
    assert.deepEqual(Object.keys(record).sort(), keys, `record ${record.code} keys`);
    assert.equal(record.countryId, 91);
  }
});

test('emails look like email addresses', () => {
  const bad = data.records.filter(record => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(record.email));
  assert.deepEqual(bad.map(record => record.code), []);
});

test('arabic names contain Arabic script', () => {
  const bad = data.records.filter(record => record.nameAr.trim() && !/[؀-ۿ]/.test(record.nameAr));
  assert.deepEqual(bad.map(record => record.code), []);
});

test('pages are contiguous and agree with pageSize', () => {
  let offset = 0;
  for (const page of data.pages) {
    assert.equal(page.offset, offset);
    assert.ok(page.count <= data.pageSize);
    assert.equal(page.total, data.totalReported);
    offset += page.count;
  }
  assert.equal(offset, data.records.length);
});

test('unusual phone formats without a warning are not introduced silently', () => {
  // Every phone that is not a plain 10-digit number or a 91-prefixed 12-digit number
  // should either be flagged in contactWarnings or be a recognised landline/mobile shape.
  const isCommon = digits => /^\d{10}$/.test(digits) || /^91\d{10}$/.test(digits);
  const unflagged = data.records.filter(record => {
    const digits = record.mobileNo.replace(/\D/g, '');
    return !isCommon(digits) && !data.contactWarnings[record.code];
  });
  assert.deepEqual(unflagged.map(record => `${record.code}:${record.mobileNo}`), []);
});

const negativeCases = [
  ['empty records', d => { d.records = []; }, /non-empty records/],
  ['missing name', d => { delete d.records[0].nameEn; }, /Record 1 has missing/],
  ['blank city', d => { d.records[0].cityNameEn = '  '; }, /Record 1 has missing/],
  ['non-integer code', d => { d.records[0].code = '1004424'; }, /Record 1 has missing/],
  ['duplicate id', d => { d.records[1].id = d.records[0].id; }, /duplicate identifier/],
  ['duplicate code', d => { d.records[1].code = d.records[0].code; }, /duplicate identifier/],
  ['wrong country', d => { d.records[2].countryId = 966; }, /different country/],
  ['bad total', d => { d.totalReported += 1; }, /record totals/],
  ['bad source url', d => { d.source = 'javascript:alert(1)'; }, /source metadata/],
  ['bad date', d => { d.completedAt = 'yesterday'; }, /source metadata/],
  ['page totals', d => { d.pages[0].count -= 1; }, /page counts/],
  ['empty pages', d => { d.pages = []; }, /page counts/],
  ['duplicate city summary label', d => { d.cityCounts.push(d.cityCounts[0]); }, /cityCounts/],
  ['duplicate state summary label', d => { d.stateCounts.push(d.stateCounts[0]); }, /stateCounts/],
  ['string country id', d => { d.countryId = '91'; }, /source metadata/],
  ['bare source url', d => { d.source = 'http://'; }, /source metadata/],
  ['source url with a space', d => { d.source = 'https://exa mple.com'; }, /source metadata/],
  ['orphan warning', d => { d.contactWarnings['999999999'] = 'x'; }, /unknown agent code/],
  ['city summary', d => { d.records[0].cityNameEn = 'Elsewhere'; }, /cityCounts/],
  ['state summary', d => { d.records[0].state = 'Goa'; }, /stateCounts/],
  ['range summary', d => { d.records[0].classificationInfo.nameEn = 'Purple range'; }, /rangeCounts/]
];

for (const [name, mutate, message] of negativeCases) {
  test(`validation rejects: ${name}`, () => {
    const broken = clone();
    mutate(broken);
    assert.throws(() => validateData(broken), message);
  });
}
