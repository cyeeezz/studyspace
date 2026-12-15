import { expect, test, type Page } from '@playwright/test';

const tip = (page: Page) => page.locator('.product-tour');
async function ready(page: Page, route = '/demo') {
  await page.goto(route);
  await expect(page.locator('.workspace')).toHaveAttribute('data-ready', 'true');
  await expect(tip(page)).toBeVisible();
}
async function next(page: Page) { await tip(page).getByRole('button', { name: 'Next', exact: true }).click(); }
async function finish(page: Page) {
  for (let i = 0; i < 12; i++) {
    const last = tip(page).getByRole('button', { name: 'Finish', exact: true });
    if (await last.count()) { await last.click(); return; }
    await next(page);
  }
  throw new Error('Tour did not finish within its short step limit');
}
async function noOverlap(page: Page) {
  await expect.poll(async () => page.evaluate(() => {
    const target = document.querySelector('[data-tour-highlight]')?.getBoundingClientRect();
    const card = document.querySelector('.product-tour')?.getBoundingClientRect();
    return !!target && !!card && card.left >= 0 && card.top >= 0 && card.right <= innerWidth && card.bottom <= innerHeight &&
      (card.bottom <= target.top || card.top >= target.bottom || card.right <= target.left || card.left >= target.right);
  })).toBe(true);
}

test('Home is contextual, keyboard skippable, resumable and v1-independent', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('studyspace:tour:v1:demo', 'complete'));
  await ready(page);
  await expect(tip(page)).toContainText('Home · 1 of 6');
  await next(page);
  await expect(tip(page)).toContainText('Understand the suggestion');
  await page.reload();
  await expect(tip(page)).toContainText('Understand the suggestion');
  await page.keyboard.press('Escape');
  await expect(tip(page)).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Tutorial help' })).toBeVisible();
  await expect(tip(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Tutorial help' }).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Restart current tour' }).click();
  await next(page);
  await tip(page).getByRole('button', { name: 'Back', exact: true }).click();
  await finish(page);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Tutorial help' })).toBeVisible();
  await expect(tip(page)).toHaveCount(0);
});

test('skip-all and demo reset preserve guidance choices; tutorial reset preserves study data', async ({ page }) => {
  await ready(page);
  await tip(page).getByRole('button', { name: 'Skip all tours' }).click();
  await page.goto('/profile');
  await expect(page.locator('.workspace')).toHaveAttribute('data-ready', 'true');
  await expect(tip(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Reset demo changes' }).click();
  await page.getByRole('button', { name: 'Reset demo', exact: true }).click();
  await page.reload();
  await expect(page.locator('.workspace')).toHaveAttribute('data-ready', 'true');
  await expect(tip(page)).toHaveCount(0);
  const before = await page.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([key]) => !key.startsWith('studyspace:tour:'))));
  await page.getByRole('button', { name: 'Tutorial help' }).click();
  await page.getByText('Reset tutorial preferences', { exact: true }).click();
  await page.getByRole('button', { name: 'Reset tutorials only' }).click();
  await expect(tip(page)).toContainText('Profile');
  expect(await page.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([key]) => !key.startsWith('studyspace:tour:'))))).toEqual(before);
});

test('Subjects, Materials, topic review and map guidance follows real controls without AI', async ({ page }) => {
  const calls: string[] = [];
  page.on('request', request => { if (request.method() !== 'GET' && request.url().includes('/account/')) calls.push(request.url()); });
  await ready(page, '/subjects');
  await next(page); await next(page);
  await expect(page.locator('[data-tour-highlight]')).toHaveText('Materials');
  await page.getByRole('button', { name: 'Materials', exact: true }).click();
  await expect(tip(page)).toContainText('Demo selection remembers filenames');
  await page.getByRole('button', { name: 'Review sample topics' }).click();
  await expect(tip(page)).toContainText('Choose useful suggestions');
  await finish(page);
  await expect(page.getByRole('button', { name: /^Confirm 2 topics$/ })).toBeVisible();
  await page.getByRole('button', { name: 'Knowledge Map', exact: true }).click();
  await expect(tip(page)).toContainText('Knowledge map');
  await finish(page);
  expect(calls).toEqual([]);
});

test('Study activities remain student-controlled and feedback explains self-assessment', async ({ page }) => {
  await ready(page, '/study?subject=biology&topic=biology-1&activity=notes');
  await finish(page);
  await expect(tip(page)).toContainText('Study · Notes');
  await finish(page);
  await page.getByRole('button', { name: /^Flashcards/ }).click();
  await expect(tip(page)).toContainText('Recall before revealing');
  await page.locator('.flashcard').click();
  await expect(page.getByRole('button', { name: 'Again', exact: true })).toBeVisible();
  await expect(tip(page)).toContainText('Rate your recall');
  await tip(page).getByRole('button', { name: 'Skip all tours' }).click();
  await page.getByRole('button', { name: /^Quiz/ }).first().click();
  await expect(page.getByRole('heading', { name: 'Practice quiz' })).toBeVisible();
});

test('Calendar session details and move dialog stay usable without saving', async ({ page }) => {
  await ready(page, '/calendar');
  await page.locator('.task > summary').first().click();
  await expect(tip(page)).toContainText('Calendar · Session');
  await page.getByRole('button', { name: 'Move task', exact: true }).first().click();
  await expect(tip(page)).toContainText('Calendar · Move');
  await expect(page.locator('dialog .product-tour')).toBeVisible();
  if (process.env.STUDY_TOUR_SCREENSHOTS) await page.screenshot({ path: process.env.STUDY_TOUR_SCREENSHOTS + '/Studyspace_Contextual_Tour_Calendar.png' });
  await noOverlap(page);
  await page.keyboard.press('Escape');
  await expect(tip(page)).toHaveCount(0);
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('help opens map guidance and unavailable targets do not trap navigation', async ({ page }) => {
  await ready(page, '/subjects');
  await tip(page).getByRole('button', { name: 'Skip all tours' }).click();
  await page.getByRole('button', { name: 'Tutorial help' }).click();
  await page.getByRole('button', { name: 'Knowledge map', exact: true }).click();
  await expect(tip(page)).toContainText('Open the knowledge map');
  await page.getByRole('button', { name: 'Knowledge Map', exact: true }).click();
  await page.getByRole('button', { name: 'Tutorial help' }).click();
  await page.getByRole('button', { name: 'Restart current tour' }).click();
  await expect(tip(page)).toContainText('Explore a topic');
  await page.keyboard.press('Escape');
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await expect(page).toHaveURL(/\/demo$/);
});

test('desktop and narrow mobile anchor layout, scrolling, resize and missing targets', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await ready(page);
  await noOverlap(page);
  const output = process.env.STUDY_TOUR_SCREENSHOTS;
  if (output) await page.screenshot({ path: output + '/Studyspace_Contextual_Tour_Desktop.png' });
  await page.setViewportSize({ width: 360, height: 640 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await noOverlap(page);
  if (output) await page.screenshot({ path: output + '/Studyspace_Contextual_Tour_Mobile.png' });
  for (let i = 0; i < 5; i++) { await next(page); await noOverlap(page); }
  await page.locator('[data-tour-highlight]').evaluate(element => element.remove());
  await expect(tip(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(tip(page)).toHaveCount(0);
});
