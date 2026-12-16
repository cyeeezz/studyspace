import { expect, test, type Page } from '@playwright/test';

async function context(page: Page, route: string) {
  if (new URL(page.url()).pathname !== route) await page.goto(route);
  await expect(page.locator('.workspace')).toHaveAttribute('data-ready', 'true');
  if (!(await page.evaluate(() => localStorage.getItem('studyspace:tour:v2:demo')))) {
    await page.getByRole('region', { name: 'Essential Tour', exact: true }).getByRole('button', { name: 'Skip tour' }).click();
  }
  await page.getByRole('button', { name: 'Tutorial help' }).click();
  await page.getByRole('button', { name: 'Restart current tour' }).click();
  await expect(page.locator('.product-tour')).toBeVisible();
}
async function inside(page: Page) {
  await expect.poll(async () => page.evaluate(() => {
    const target = document.querySelector('[data-tour-highlight]')?.getBoundingClientRect();
    const card = document.querySelector('.product-tour')?.getBoundingClientRect();
    return !!target && !!card && card.left >= 0 && card.top >= 0 && card.right <= innerWidth && card.bottom <= innerHeight &&
      (card.bottom <= target.top || card.top >= target.bottom || card.right <= target.left || card.left >= target.right);
  })).toBe(true);
}

test('contextual help remains available without restarting the complete walkthrough', async ({ page }) => {
  await context(page, '/demo');
  await expect(page.locator('.product-tour')).toContainText('Home');
  await page.locator('.product-tour').getByRole('button', { name: 'Next' }).click();
  await page.reload();
  await expect(page.locator('.product-tour')).toHaveCount(0);
  await page.getByRole('button', { name: 'Tutorial help' }).click();
  await page.getByRole('button', { name: 'Resume tour' }).click();
  await expect(page.locator('.product-tour')).toContainText('Understand the suggestion');
  await page.keyboard.press('Escape');
  await expect(page.locator('.product-tour')).toHaveCount(0);
});

test('Materials and map contextual guidance uses real controls without AI requests', async ({ page }) => {
  const calls: string[] = [];
  page.on('request', request => { if (request.method() !== 'GET' && /\/account\//.test(request.url())) calls.push(request.url()); });
  await context(page, '/subjects');
  await page.locator('.product-tour').getByRole('button', { name: 'Skip tour', exact: true }).click();
  await page.getByRole('button', { name: 'Materials', exact: true }).click();
  await expect(page.getByRole('button', { name: 'View sample' }).first()).toBeVisible();
  await context(page, '/subjects');
  await expect(page.locator('.product-tour')).toContainText('Materials');
  await page.getByRole('button', { name: 'View sample' }).first().click();
  await expect(page.getByRole('dialog')).toContainText('Sample source text');
  await page.getByRole('button', { name: 'Close dialog' }).click();
  await page.getByRole('button', { name: 'Tutorial help' }).click();
  await page.getByRole('region', { name: 'Tutorial help' }).getByRole('button', { name: 'Knowledge map', exact: true }).click();
  await expect(page.locator('.product-tour')).toContainText('Open the knowledge map');
  await page.getByRole('button', { name: 'Knowledge Map', exact: true }).click();
  await expect(page.locator('.product-tour')).toContainText('Explore a topic');
  await page.getByRole('button', { name: 'Tutorial help' }).click();
  await page.getByRole('region', { name: 'Tutorial help' }).getByRole('button', { name: 'Materials', exact: true }).click();
  await expect(page.locator('.product-tour')).toContainText('Open Materials');
  expect(calls).toEqual([]);
});

test('Calendar dialog tooltip stays in view and closes without changing the plan', async ({ page }) => {
  await context(page, '/calendar');
  await page.locator('.task > summary').first().click();
  await page.getByRole('button', { name: 'Tutorial help' }).click();
  await page.getByRole('button', { name: 'Restart current tour' }).click();
  await page.getByRole('button', { name: 'Move task', exact: true }).first().click();
  await expect(page.locator('dialog .product-tour')).toBeVisible();
  await inside(page);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.locator('dialog .product-tour')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('opaque tooltip remains positioned on narrow mobile screens', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await context(page, '/demo');
  await inside(page);
  await expect.poll(async () => page.locator('.product-tour').evaluate(node => getComputedStyle(node).backgroundColor)).toBe('rgb(255, 252, 248)');
  const output = process.env.STUDY_TOUR_SCREENSHOTS;
  if (output) await page.screenshot({ path: output + '/Studyspace_Walkthrough_Mobile.png' });
});

test('the tour works when the browser has no checkVisibility method', async ({ page }) => {
  await page.addInitScript(() => { Reflect.deleteProperty(Element.prototype, 'checkVisibility'); });
  await page.goto('/demo');
  await page.getByRole('button', { name: 'Start tour' }).click();
  await expect(page.getByRole('button', { name: 'Open Subjects' })).toBeVisible();
  await inside(page);
});
