import { expect, test, type Page } from '@playwright/test';

const card = (page: Page) => page.getByRole('region', { name: 'Essential Tour step', exact: true });
const output = process.env.STUDY_TOUR_SCREENSHOTS;
async function shot(page: Page, name: string) {
  if (output) await page.screenshot({ path: output + '/Studyspace_Essential_' + name + '.png' });
}
async function checkCard(page: Page, title: string) {
  await expect(card(page).getByRole('heading')).toHaveText(title);
  await page.mouse.move(1, 1);
  await expect(card(page).locator('.tour-next')).toHaveCSS('background-color', 'rgb(169, 64, 37)');
  await expect(card(page)).toHaveCSS('background-color', 'rgb(255, 252, 248)');
  await expect.poll(() => card(page).evaluate(element => {
    const box = element.getBoundingClientRect();
    const target = document.querySelector('.tour-spotlight')?.getBoundingClientRect();
    return box.top >= 0 && box.left >= 0 && box.bottom <= innerHeight && box.right <= innerWidth &&
      (!target || box.right <= target.left || box.left >= target.right || box.bottom <= target.top || box.top >= target.bottom);
  })).toBe(true);
}
const next = (page: Page) => card(page).locator('.tour-next').click();

for (const width of [1280, 360]) {
  test(`fresh demo visitor completes the Essential Tour at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 360 ? 640 : 800 });
    const phone = width === 360;
    await page.goto('/demo');
    await expect(page.locator('.workspace')).toHaveAttribute('data-ready', 'true');
    const savedDemo = await page.evaluate(() => localStorage.getItem('study-workspace-demo-v2'));
    const welcome = page.getByRole('region', { name: 'Essential Tour', exact: true });
    await expect(welcome).toBeVisible();
    await expect(welcome.getByRole('button', { name: 'Start tour' })).toHaveCSS('background-color', 'rgb(169, 64, 37)');
    await welcome.getByRole('button', { name: 'Start tour' }).click();
    await checkCard(page, 'Find a useful next step');
    await expect(card(page)).toContainText('Chapter 1 of 7');
    await shot(page, phone ? 'Mobile' : 'Home');

    if (phone) await next(page);
    else await page.locator('[data-tour-nav="Subjects"]').press('Enter');
    await checkCard(page, 'Keep subjects and sources together');
    if (phone) await page.getByRole('button', { name: 'Materials', exact: true }).click();
    else await next(page);
    await checkCard(page, 'Start with your own material');
    await expect(page.getByRole('button', { name: 'Materials', exact: true })).toHaveAttribute('aria-pressed', 'true');
    if (!phone) await shot(page, 'Subjects');
    await next(page);
    await checkCard(page, 'Check where a suggestion came from');
    await expect(page.getByRole('dialog')).toContainText('Sample source text');
    await next(page);
    await checkCard(page, 'See how your topics connect');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Topics', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await next(page);
    await checkCard(page, 'Inspect a topic');
    await expect(page.locator('.graph-legend')).toBeVisible();
    await next(page);

    await checkCard(page, 'Follow a planned session');
    await next(page);
    await checkCard(page, 'Recall before revealing');
    if (phone) await next(page);
    else await page.locator('.flashcard').click();
    await checkCard(page, 'Choose your own pace');
    await expect(page.locator('.flashcard')).toHaveAttribute('aria-pressed', 'true');
    if (!phone) await shot(page, 'Study');
    await next(page);
    await checkCard(page, 'Pick an activity');
    await expect(page.getByRole('button', { name: 'Free study', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('group', { name: 'Study resources' })).toBeVisible();
    await next(page);
    await checkCard(page, 'Use mastery as a guide');
    await expect(page.locator('.graph-inspector .topic-metrics')).toBeVisible();
    await next(page);

    await checkCard(page, 'Make time for study and rest');
    await next(page);
    await checkCard(page, 'Keep control of your plan');
    await expect(page.locator('.task[open] .task-detail').first()).toBeVisible();
    if (!phone) await shot(page, 'Calendar');
    await next(page);
    await checkCard(page, 'See effort and progress separately');
    await expect(card(page)).toContainText('Chapter 7 of 7');
    await card(page).getByRole('button', { name: 'Finish' }).click();
    await expect(page).toHaveURL(/\/demo$/);
    await expect(card(page)).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('study-workspace-demo-v2'))).toBe(savedDemo);
    await page.reload();
    await expect(page.getByRole('region', { name: 'Essential Tour' })).toHaveCount(0);
    await page.locator('[data-tour-nav="Calendar"]').click();
    await expect(page.getByRole('heading', { name: 'Calendar', exact: true })).toBeVisible();
  });
}

test('restores a chapter, goes back, skips and restarts through Help', async ({ page }) => {
  await page.goto('/demo');
  await page.getByRole('button', { name: 'Start tour' }).click();
  await next(page);
  await checkCard(page, 'Keep subjects and sources together');
  await page.getByRole('button', { name: 'Tutorial help' }).click();
  await page.getByRole('button', { name: 'Resume Essential Tour' }).click();
  await checkCard(page, 'Keep subjects and sources together');
  await card(page).getByRole('button', { name: 'Back' }).click();
  await expect(page).toHaveURL(/\/demo$/);
  await checkCard(page, 'Find a useful next step');
  await page.reload();
  await checkCard(page, 'Find a useful next step');
  await card(page).getByRole('button', { name: 'Skip tour' }).click();
  await expect(card(page)).toHaveCount(0);
  await page.locator('[data-tour-nav="Subjects"]').click();
  await page.getByRole('button', { name: 'Materials', exact: true }).click();
  await expect(card(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Tutorial help' }).click();
  await page.getByRole('button', { name: 'Restart Essential Tour' }).click();
  await expect(page.getByRole('region', { name: 'Essential Tour', exact: true })).toBeVisible();
});
