/*
 * Shared, DOM-free logic for the Nusuk agent directory.
 * Loaded by index.html as a classic script (exposes `DirectoryCore`) and by
 * the Node test suite via require().
 */
(function (root, factory) {
  const core = factory();
  if (typeof module === 'object' && module.exports) module.exports = core;
  else root.DirectoryCore = core;
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const RECORD_STRING_FIELDS = ['nameEn', 'nameAr', 'cityNameEn', 'cityNameAr', 'state', 'mobileNo', 'email', 'address'];
  const RECORD_INTEGER_FIELDS = ['id', 'code', 'cid', 'countryId'];

  /**
   * Normalise text for forgiving, case-insensitive matching:
   * Unicode compatibility forms, Latin diacritics, Arabic diacritics/tatweel,
   * common Arabic letter variants, punctuation and repeated whitespace.
   */
  function normalizeText(value) {
    return String(value ?? '')
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[ً-ٰٟـ]/g, '')
      .replace(/[آأإٱ]/g, 'ا')
      .replace(/ى/g, 'ي')
      .replace(/ة/g, 'ه')
      .replace(/ی/g, 'ي')
      .replace(/ک/g, 'ك')
      .replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 0x0660))
      .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 0x06F0))
      .toLocaleLowerCase('en')
      .replace(/[^\p{L}\p{N}@.]+/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function digitsOnly(value) {
    return String(value ?? '').replace(/\D/g, '');
  }

  /** Split a query into normalised tokens; every token must match (AND). */
  function tokenizeQuery(query) {
    const normalized = normalizeText(query);
    return normalized ? normalized.split(' ') : [];
  }

  /** Build the searchable representation of a record. */
  function buildSearchEntry(record, warning) {
    const text = normalizeText([
      record.nameEn, record.nameAr, record.code, record.state, record.cityNameEn, record.cityNameAr,
      record.mobileNo, record.email, record.address, record.classificationInfo && record.classificationInfo.nameEn,
      record.classificationInfo && record.classificationInfo.nameAr, warning || ''
    ].join(' '));
    return { text, phoneDigits: digitsOnly(record.mobileNo) };
  }

  /**
   * True when every query token appears in the record text. A query that is
   * mostly a phone number (e.g. "+91 98201-70275") is also matched against
   * the listed phone digits with formatting ignored.
   */
  function matchesQuery(entry, query) {
    const tokens = tokenizeQuery(query);
    if (!tokens.length) return true;
    if (tokens.every(token => entry.text.includes(token))) return true;
    const queryDigits = digitsOnly(query);
    const looksLikePhone = queryDigits.length >= 4 && !/[\p{L}]/u.test(query);
    return looksLikePhone && entry.phoneDigits.includes(queryDigits);
  }

  function countBy(records, keyOf) {
    const counts = new Map();
    for (const record of records) {
      const key = keyOf(record);
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return counts;
  }

  function sameCounts(map, expected) {
    if (expected.size !== map.size) return false;
    for (const [label, count] of expected) if (map.get(label) !== count) return false;
    return true;
  }

  function labelCountList(value) {
    if (!Array.isArray(value) || value.some(item => !item || typeof item.label !== 'string' || !Number.isInteger(item.count))) return null;
    const counts = new Map(value.map(item => [item.label, item.count]));
    // A repeated label would collapse in the Map and could hide a wrong total.
    return counts.size === value.length ? counts : null;
  }

  /**
   * Validate the dataset structure and internal consistency. Throws an Error
   * describing the first problem found. Optional summary fields (pages,
   * cityCounts, stateCounts, rangeCounts) are cross-checked when present.
   */
  function validateData(data) {
    if (!data || !Array.isArray(data.records) || !data.records.length) {
      throw new Error('The dataset must contain a non-empty records array.');
    }
    if (typeof data.country !== 'string' || !data.country.trim() ||
        typeof data.scope !== 'string' || !data.scope.trim() ||
        (data.countryId !== undefined && !Number.isInteger(data.countryId)) ||
        typeof data.source !== 'string' || !/^https?:\/\/[^\s/?#]+[^\s]*$/i.test(data.source) ||
        typeof data.completedAt !== 'string' || !Number.isFinite(Date.parse(data.completedAt)) ||
        !Array.isArray(data.pages) || !Number.isInteger(data.totalReported) ||
        !Number.isInteger(data.pageSize) || data.pageSize < 1 || !data.contactWarnings ||
        typeof data.contactWarnings !== 'object' || Array.isArray(data.contactWarnings) ||
        Object.values(data.contactWarnings).some(value => typeof value !== 'string')) {
      throw new Error('The dataset has missing or invalid source metadata.');
    }
    const ids = new Set();
    const codes = new Set();
    for (const [index, record] of data.records.entries()) {
      if (!record || RECORD_STRING_FIELDS.some(key => typeof record[key] !== 'string') ||
          !record.state.trim() || !record.nameEn.trim() || !record.cityNameEn.trim() ||
          RECORD_INTEGER_FIELDS.some(key => !Number.isInteger(record[key])) ||
          !record.classificationInfo || typeof record.classificationInfo.nameEn !== 'string' ||
          !record.classificationInfo.nameEn.trim() ||
          typeof record.classificationInfo.nameAr !== 'string') {
        throw new Error(`Record ${index + 1} has missing or invalid agency fields.`);
      }
      if (Number.isInteger(data.countryId) && record.countryId !== data.countryId) {
        throw new Error(`Record ${index + 1} belongs to a different country ID.`);
      }
      if (ids.has(record.id) || codes.has(record.code)) {
        throw new Error(`Record ${index + 1} has a duplicate identifier or displayed code.`);
      }
      ids.add(record.id);
      codes.add(record.code);
    }
    if (data.recordsFetched !== data.records.length || data.totalReported !== data.records.length ||
        data.uniqueInternalIds !== ids.size || data.uniqueDisplayedCodes !== codes.size) {
      throw new Error('The record totals do not match the dataset metadata.');
    }
    const pageTotal = data.pages.reduce((sum, page) => sum + (page && Number.isInteger(page.count) ? page.count : NaN), 0);
    if (pageTotal !== data.records.length) {
      throw new Error('The page counts do not add up to the record total.');
    }
    for (const key of Object.keys(data.contactWarnings)) {
      if (!codes.has(Number(key))) throw new Error(`A contact warning refers to unknown agent code ${key}.`);
    }
    const checks = [
      ['cityCounts', record => record.cityNameEn],
      ['stateCounts', record => record.state]
    ];
    for (const [field, keyOf] of checks) {
      if (data[field] === undefined) continue;
      const expected = labelCountList(data[field]);
      if (!expected || !sameCounts(countBy(data.records, keyOf), expected)) {
        throw new Error(`The ${field} summary does not match the records.`);
      }
    }
    if (data.rangeCounts !== undefined) {
      const expected = data.rangeCounts && typeof data.rangeCounts === 'object' && !Array.isArray(data.rangeCounts)
        ? new Map(Object.entries(data.rangeCounts)) : null;
      if (!expected || !sameCounts(countBy(data.records, record => record.classificationInfo.nameEn), expected)) {
        throw new Error('The rangeCounts summary does not match the records.');
      }
    }
    return true;
  }

  function csvCell(value) {
    let text = String(value ?? '');
    // Prevent source text from being interpreted as a spreadsheet formula.
    if (/^\s*[=+\-@]/.test(text) || /^[\t\r\n]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  }

  return { normalizeText, digitsOnly, tokenizeQuery, buildSearchEntry, matchesQuery, validateData, csvCell, countBy };
}));
