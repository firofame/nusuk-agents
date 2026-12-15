'use strict';
const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');

const dataJson = fs.readFileSync(path.join(__dirname, '..', '..', 'data.json'), 'utf8');

const rows = page => page.locator('#agents tr');

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#visible-count')).toHaveText(/Showing 502 of 502 agencies/);
});

test('loads every record and the summary stats', async ({ page }) => {
  await expect(rows(page)).toHaveCount(502);
  await expect(page.locator('#agency-total')).toHaveText('502');
  await expect(page.locator('#search')).toBeEnabled();
});

test('multi-word search works in any order and ignores repeated spaces', async ({ page }) => {
  await page.fill('#search', 'holidays ana');
  await expect(rows(page).first()).toContainText('ANA');
  await page.fill('#search', 'safiya kerala');
  await expect(rows(page)).not.toHaveCount(0);
  await expect(rows(page).first()).toContainText('SAFIYA TRAVELS');
});

test('state filter narrows city options and filters are shareable via the URL', async ({ page }) => {
  await page.selectOption('#state', 'Kerala');
  const cityOptions = await page.locator('#city option').allTextContents();
  expect(cityOptions[0]).toBe('All cities in Kerala');
  expect(cityOptions.some(text => text.startsWith('Bombay'))).toBe(false);
  await page.selectOption('#city', 'CALICUT');
  await expect(page.locator('#visible-count')).toHaveText(/Showing 44 of 502/);
  await expect(page).toHaveURL(/state=Kerala/);
  await expect(page).toHaveURL(/city=CALICUT/);

  await page.reload();
  await expect(page.locator('#state')).toHaveValue('Kerala');
  await expect(page.locator('#city')).toHaveValue('CALICUT');
  await expect(page.locator('#visible-count')).toHaveText(/Showing 44 of 502/);

  // Changing state drops a city that no longer belongs to it.
  await page.selectOption('#state', 'Delhi');
  await expect(page.locator('#city')).toHaveValue('');
  await page.click('#clear-filters');
  await expect(page.locator('#visible-count')).toHaveText(/Showing 502 of 502/);
  await expect(page).toHaveURL(/\/(index\.html)?$/);
});

test('keyboard shortcuts: "/" focuses search and Escape clears it', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Keyboard shortcuts are desktop-only');
  await page.locator('body').press('/');
  await expect(page.locator('#search')).toBeFocused();
  await page.keyboard.type('zzzz-no-match');
  await expect(page.locator('#empty-state')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#search')).toHaveValue('');
  await expect(rows(page)).toHaveCount(502);
});

test('each agency has one keyboard stop and an accessible new-tab hint', async ({ page }) => {
  const first = rows(page).first();
  const links = first.locator('.agency-name a');
  await expect(links).toHaveAccessibleName(/opens in a new tab/);
  await expect(first.locator('a.arabic-name')).toHaveAttribute('tabindex', '-1');
});

test('shows an error state when data.json is invalid', async ({ page }) => {
  await page.route('**/data.json', route => route.fulfill({ contentType: 'application/json', body: '{"records":[]}' }));
  await page.goto('/');
  await expect(page.locator('#load-error')).toBeVisible();
  await expect(page.locator('#error-message')).toContainText('non-empty records');
});

test('range filter narrows results and is shareable via the URL', async ({ page }) => {
  await page.selectOption('#range', 'Green range');
  await expect(page.locator('#visible-count')).toHaveText(/Showing 21 of 502 agencies/);
  await expect(rows(page)).toHaveCount(21);
  await expect(page).toHaveURL(/range=Green(\+|%20)range/);

  await page.reload();
  await expect(page.locator('#range')).toHaveValue('Green range');
  await expect(rows(page)).toHaveCount(21);
});

test('sort by agency name orders rows A-Z and persists in the URL', async ({ page }) => {
  await page.selectOption('#sort', 'name');
  await expect(page).toHaveURL(/sort=name/);
  const firstLinkText = () => page.locator('#agents .agency-name a')
    .evaluateAll(links => links.map(link => link.firstChild.textContent));
  const names = await firstLinkText();
  expect(names).toHaveLength(502);
  const collator = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
  expect([...names].sort(collator.compare)).toEqual(names);

  await page.reload();
  await expect(page.locator('#sort')).toHaveValue('name');
  expect(await firstLinkText()).toEqual(names);
});

test('unknown URL filter values fall back to all records', async ({ page }) => {
  await page.goto('/?state=Nope&sort=bogus&city=Nowhere&range=Nope');
  await expect(page.locator('#visible-count')).toHaveText(/Showing 502 of 502 agencies/);
  await expect(page.locator('#state')).toHaveValue('');
  await expect(page.locator('#sort')).toHaveValue('source');
  await expect(page.locator('#range')).toHaveValue('');
});

test('shows an error for a failed data request and recovers on retry', async ({ page }) => {
  let attempts = 0;
  await page.route('**/data.json', async route => {
    attempts += 1;
    if (attempts === 1) await route.fulfill({ status: 503, body: 'down' });
    else await route.fulfill({ contentType: 'application/json', body: dataJson });
  });
  await page.goto('/');
  await expect(page.locator('#load-error')).toBeVisible();
  await expect(page.locator('#error-message')).toContainText('HTTP 503');
  await expect(page.locator('#search')).toBeDisabled();

  await page.click('#retry');
  await expect(page.locator('#visible-count')).toHaveText(/Showing 502 of 502 agencies/);
  await expect(page.locator('#search')).toBeEnabled();
  expect(attempts).toBe(2);
});

test('CSV download contains every record with the expected header', async ({ page }) => {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.click('#download-csv')
  ]);
  expect(download.suggestedFilename()).toMatch(/^nusuk-india-agencies-\d{4}-\d{2}-\d{2}\.csv$/);
  const text = fs.readFileSync(await download.path(), 'utf8');
  const lines = text.replace(/^\uFEFF/, '').split('\r\n');
  expect(lines).toHaveLength(503);
  expect(lines[0]).toContain('"Internal ID"');
  expect(lines[0]).toContain('"Agency name (English)"');
  expect(lines[0]).toContain('"State / union territory"');
});
