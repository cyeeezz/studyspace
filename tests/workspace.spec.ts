import { expect, test } from '@playwright/test';

for (const [width, height] of [[1440, 900], [1024, 768], [390, 844]]) {
  test(`all routes and the dock fit at ${width} × ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await expect(page.locator('.workspace')).toHaveAttribute('data-ready', 'true');
    for (const [label, heading] of [['Home', 'Good morning, Maya'], ['Study', 'Study'], ['Subjects', 'Subjects'], ['Calendar', 'Calendar'], ['Profile', 'Profile']]) {
      const link = page.getByRole('navigation').getByRole('link', { name: label, exact: true });
      await link.click();
      await expect(link).toHaveAttribute('aria-current', 'page');
      await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
      const geometry = await page.evaluate(() => {
        const main = document.querySelector('.scroll-area')!;
        const dock = document.querySelector('nav')!;
        return { overflow: document.documentElement.scrollWidth > innerWidth, footerClearance: dock.getBoundingClientRect().top - main.getBoundingClientRect().bottom, motion: getComputedStyle(dock.firstElementChild!).transitionDuration };
      });
      expect(geometry.overflow).toBe(false);
      expect(geometry.footerClearance).toBeGreaterThanOrEqual(0);
      expect(parseFloat(geometry.motion)).toBeLessThan(0.01);
      if (label === 'Profile') await expect(page.locator('.recharts-area')).toBeAttached();
      if (process.env.STUDY_SCREENSHOTS) {
        await page.screenshot({ path: `${process.env.STUDY_SCREENSHOTS}/${label.toLowerCase()}-${width}.png` });
        if (label === 'Profile') {
          await page.getByRole('heading', { name: 'Estimated mastery' }).scrollIntoViewIfNeeded();
          await page.screenshot({ path: `${process.env.STUDY_SCREENSHOTS}/profile-chart-${width}.png` });
        }
      }
    }
    await page.goto('/onboarding');
    await expect(page.locator('.workspace')).toHaveAttribute('data-ready', 'true');
    await expect(page.getByRole('heading', { name: 'Setup preview' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    if (process.env.STUDY_SCREENSHOTS) await page.screenshot({ path: `${process.env.STUDY_SCREENSHOTS}/setup-${width}.png` });
  });
}

test('keyboard navigation exposes focus and a skip link', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.workspace')).toHaveAttribute('data-ready', 'true');
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to content' });
  await expect(skip).toBeFocused();
  expect(await skip.evaluate(element => getComputedStyle(element).outlineStyle)).toBe('solid');
  await page.keyboard.press('Enter');
  await expect(page.locator('main')).toBeFocused();
});

test('appearance persists and demo reset restores the fixtures', async ({ page }) => {
  await page.goto('/profile');
  await expect(page.locator('.workspace')).toHaveAttribute('data-ready', 'true');
  await page.getByRole('button', { name: 'Dark', exact: true }).click();
  await expect(page.locator('.workspace')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('.workspace')).toHaveAttribute('data-theme', 'dark');
  if (process.env.STUDY_SCREENSHOTS) await page.screenshot({ path: `${process.env.STUDY_SCREENSHOTS}/profile-dark.png` });
  await page.getByRole('button', { name: 'Reset demo changes' }).click();
  await page.getByRole('button', { name: 'Reset demo', exact: true }).click();
  await expect(page.locator('.workspace')).toHaveAttribute('data-theme', 'light');
  await expect(page.getByText('42', { exact: true })).toBeVisible();
});

test('subject edit, file selection and calendar rescheduling', async ({ page }) => {
  await page.goto('/subjects');
  await expect(page.locator('.workspace')).toHaveAttribute('data-ready', 'true');
  await page.getByRole('button', { name: 'Add subject' }).click();
  await page.getByLabel('Subject name').fill('History');
  await page.getByRole('button', { name: 'Save subject' }).click();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByLabel('Subject name').fill('Modern History');
  await page.getByRole('button', { name: 'Save subject' }).click();
  await page.getByRole('button', { name: 'Materials' }).click();
  await page.getByLabel('Select a PDF or text file').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('sample notes') });
  await expect(page.getByText('Demo selection saved.')).toBeVisible();
  await page.getByRole('navigation').getByRole('link', { name: 'Calendar' }).click();
  await page.getByRole('button', { name: 'Month', exact: true }).click();
  await page.locator('summary').filter({ hasText: 'Quadratic equations' }).click();
  await page.getByRole('button', { name: 'Move task' }).click();
  await page.getByLabel('New date').fill('2026-12-13');
  await page.getByRole('button', { name: 'Save new date' }).click();
  await expect(page.getByText('Demo task moved.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Sunday 13 December' })).toBeVisible();
  await page.getByLabel('Subject').selectOption('biology');
  await expect(page.getByText('No study tasks or exams.')).toBeVisible();
});

test('setup preview can be completed without optional material', async ({ page }) => {
  await page.goto('/onboarding');
  await expect(page.locator('.workspace')).toHaveAttribute('data-ready', 'true');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Subject name').fill('History');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Confirm preview' }).click();
  await expect(page.getByText('Demo setup saved. Your subject is ready to view.')).toBeVisible();
  await page.getByRole('navigation').getByRole('link', { name: 'Subjects' }).click();
  await expect(page.getByRole('button', { name: /History Not assessed/ })).toBeVisible();
});
