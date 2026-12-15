import { expect, test } from '@playwright/test';

test('demo Materials previews authored content without submitting a private upload', async ({ page }) => {
  const materialRequests: string[] = [];
  page.on('request', request => { if (request.url().includes('/account/materials/api')) materialRequests.push(request.url()); });
  await page.goto('/subjects');
  await expect(page.locator('.workspace')).toHaveAttribute('data-ready', 'true');
  await page.getByRole('button', { name: 'Skip all tours', exact: true }).click();
  await page.getByRole('button', { name: 'Materials', exact: true }).click();
  await page.getByRole('button', { name: 'View sample', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('Sample source text');
  await expect(page.getByRole('dialog')).toContainText('The cell membrane controls movement');
  await page.keyboard.press('Escape');
  await page.getByLabel('Select a PDF or text file').setInputFiles({
    name: 'Local example.txt', mimeType: 'text/plain', buffer: Buffer.from('Demo selection only.'),
  });
  await expect(page.getByText('Demo selection saved.')).toBeVisible();
  expect(materialRequests).toHaveLength(0);
});

test('demo topic review confirms seeded suggestions locally and keeps the interactive map', async ({ page }) => {
  const analysisRequests: string[] = [];
  page.on('request', request => { if (request.url().includes('/account/materials/analysis')) analysisRequests.push(request.url()); });
  await page.goto('/subjects');
  await expect(page.locator('.workspace')).toHaveAttribute('data-ready', 'true');
  await page.getByRole('button', { name: 'Skip all tours', exact: true }).click();
  await page.getByRole('button', { name: 'Materials', exact: true }).click();
  await page.getByRole('button', { name: 'Review sample topics' }).click();
  await expect(page.getByText('2 suggested topics from 1 document')).toBeVisible();
  await page.getByRole('button', { name: /^Confirm \d+ topics?$/ }).click();
  await expect(page.getByText(/Sample topics confirmed/)).toBeVisible();
  await page.getByRole('button', { name: 'Knowledge Map', exact: true }).click();
  await expect(page.getByText('Evaporation and cooling', { exact: true })).toBeVisible();
  expect(analysisRequests).toHaveLength(0);
});
