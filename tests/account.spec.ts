import { expect, test } from '@playwright/test';

test('unconfigured accounts explain the limitation and leave the demo available', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL('/');
  const welcome = page.getByRole('main');
  await expect(welcome.getByRole('link', { name: 'Create account' })).toHaveAttribute('href', '/register');
  await expect(welcome.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
  await welcome.getByRole('link', { name: 'Explore demo' }).click();
  await expect(page).toHaveURL('/demo');
  await expect(page.getByRole('heading', { name: 'Good morning, Maya' })).toBeVisible();
  await page.goto('/account');
  await expect(page).toHaveURL(/\/login\?notice=unavailable$/);
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeDisabled();
  await page.getByRole('link', { name: 'Explore demo', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Primary navigation' })).toBeVisible();
  await expect(page.getByText('Demo workspace')).toBeVisible();
});

test('callback uses a fixed internal destination for an invalid link', async ({ request }) => {
  const response = await request.get('/auth/confirm?type=invite&next=https://example.invalid', { maxRedirects: 0 });
  expect(response.status()).toBe(303);
  expect(response.headers().location).toBe('/login?notice=expired');
});

test('account entry supports responsive layouts, system appearance and keyboard focus', async ({ page }) => {
  for (const [width, height] of [[1440, 900], [1024, 768], [390, 844]]) {
    await page.setViewportSize({ width, height });
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      await page.goto('/welcome');
      await expect(page.locator('.workspace')).toHaveAttribute('data-theme', colorScheme);
      const actions = page.getByRole('main');
      const create = await actions.getByRole('link', { name: 'Create account' }).boundingBox();
      const signIn = await actions.getByRole('link', { name: 'Sign in' }).boundingBox();
      const demo = await actions.getByRole('link', { name: 'Explore demo' }).boundingBox();
      expect(create && signIn && Math.abs(create.width - signIn.width)).toBeLessThanOrEqual(1);
      expect(create?.height).toBe(signIn?.height);
      expect(demo && demo.y + demo.height).toBeLessThanOrEqual(height);
      await actions.getByRole('link', { name: 'Sign in' }).click();
      const form = page.getByRole('main');
      await expect(form.getByRole('heading', { name: 'Sign in' })).toBeVisible();
      expect(await page.locator('.scroll-area').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
      await form.getByLabel('Email address').focus();
      await page.keyboard.press('Tab');
      await expect(form.getByLabel('Password', { exact: true })).toBeFocused();
    }
  }
});
