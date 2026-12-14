import { expect, test } from '@playwright/test';

test('demo tour supports all steps, keyboard dismissal, restart and reset', async ({ page }) => {
  await page.goto('/demo');
  await expect(page.locator('.workspace')).toHaveAttribute('data-ready', 'true');
  const tour = page.getByRole('region', { name: 'Bring your materials' });
  await expect(tour).toBeVisible();
  await expect(page.locator('[data-tour-highlight]')).toHaveText('Subjects');
  const screenshots = process.env.STUDY_TOUR_SCREENSHOTS;
  if (screenshots) await page.screenshot({ path: screenshots + '/Studyspace_Tour_Desktop.png' });
  await page.keyboard.press('Escape');
  await page.reload();
  await expect(tour).toHaveCount(0);
  await page.getByRole('button', { name: 'Start product tour' }).focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/subjects$/);
  await expect(page.locator('[data-tour-highlight]')).toHaveText('Materials');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.locator('.study-spotlight[data-tour-highlight]')).toBeVisible();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.locator('[data-tour-highlight]')).toHaveText('Materials');
  for (const name of ['Find your next session', 'Practise your way', 'Understand your progress', 'Make the plan yours']) {
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page.getByRole('region', { name })).toBeVisible();
  }
  await expect(page).toHaveURL(/\/calendar$/);
  await page.getByRole('button', { name: 'Finish tour' }).click();
  await page.reload();
  await expect(page.locator('.product-tour')).toHaveCount(0);
  await page.getByRole('link', { name: 'Maya’s demo profile' }).click();
  await page.getByRole('button', { name: 'Reset demo changes' }).click();
  await page.getByRole('button', { name: 'Reset demo', exact: true }).click();
  await page.reload();
  await expect(page.locator('.product-tour')).toHaveCount(0);
});

test('mobile tour fits the viewport and falls back to navigation if the recommendation is missing', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/demo');
  await expect(page.locator('.workspace')).toHaveAttribute('data-ready', 'true');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.locator('.study-spotlight[data-tour-highlight]')).toBeInViewport();
  const skip = page.getByRole('button', { name: 'Skip tour' });
  await expect(skip).toBeInViewport();
  const screenshots = process.env.STUDY_TOUR_SCREENSHOTS;
  if (screenshots) await page.screenshot({ path: screenshots + '/Studyspace_Tour_Mobile.png' });
  await page.locator('.study-spotlight').evaluate(element => element.remove());
  await expect(page.locator('[data-tour-highlight]')).toHaveText('Home');
  await skip.click();
  await expect(page.locator('.product-tour')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Start product tour' })).toBeInViewport({ ratio: 1 });
});
