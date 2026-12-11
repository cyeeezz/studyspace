import { expect, test } from '@playwright/test';

test('demo Free study combines topics into one session', async ({ page }) => {
  await page.goto('/study?subject=biology');
  await page.getByText('Combine topics', { exact: true }).click();
  const start = page.getByRole('button', { name: /Start combined session/ });
  await expect(start).toBeDisabled();
  await page.getByRole('checkbox', { name: 'Cell structure' }).check();
  await page.getByRole('checkbox', { name: 'Cell membranes' }).check();
  await start.click();
  await expect(page.getByRole('heading', { name: '2 topics combined' })).toBeVisible();
  const lesson = page.locator('.lesson');
  await expect(lesson.getByRole('heading', { name: 'Cell structure' })).toBeVisible();
  await expect(lesson.getByRole('heading', { name: 'Cell membranes' })).toBeVisible();
  await lesson.getByRole('button', { name: /Flashcards/ }).click();
  await expect(lesson.locator('.flashcard small')).toContainText('Cell structure');
  await lesson.locator('.flashcard').click();
  await lesson.getByRole('button', { name: 'Next card' }).click();
  await expect(lesson.locator('.flashcard small')).toContainText('Cell membranes');
  // Choosing a single topic leaves the combined session.
  await page.getByRole('button', { name: /Photosynthesis/ }).first().click();
  await expect(page.getByRole('heading', { name: 'Photosynthesis' })).toBeVisible();
});
