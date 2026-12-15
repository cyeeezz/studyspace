import { expect, test } from '@playwright/test';

test('fresh demo visitor can follow a continuous, clickable walkthrough', async ({ page }) => {
  await page.goto('/demo');
  await expect(page.locator('.workspace')).toHaveAttribute('data-ready', 'true');
  await expect(page.getByRole('region', { name: 'Studyspace walkthrough' })).toBeVisible();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.locator('.product-tour')).toContainText('Home');
  const screenshots = process.env.STUDY_TOUR_SCREENSHOTS;
  if (screenshots) await page.screenshot({ path: screenshots + '/Studyspace_Walkthrough_Desktop.png' });
  await expect.poll(async () => page.locator('.product-tour').evaluate(node => getComputedStyle(node).backgroundColor)).toBe('rgb(255, 252, 248)');
  for (let i = 0; i < 45; i++) {
    const step = await page.locator('.product-tour small, .tour-welcome small').last().textContent();
    if (step?.includes('Subjects · 7 of')) break;
    await page.getByRole('button', { name: 'Next', exact: true }).last().click();
  }
  await expect(page).toHaveURL(/\/subjects$/);
  await expect(page.locator('.product-tour')).toContainText('Open Subjects');
  await page.locator('[data-tour-nav="Subjects"]').click();
  await expect(page.locator('.product-tour')).toContainText('Choose a subject');
  await page.locator('.subject-select').first().click();
  await expect(page.locator('.product-tour')).toContainText('Open Materials');
  await page.getByRole('button', { name: 'Materials', exact: true }).click();
  await expect(page.locator('.product-tour')).toContainText('Materials');
  for (let i = 0; i < 45; i++) {
    if ((await page.locator('.product-tour').textContent())?.includes('Open Study')) break;
    await page.getByRole('button', { name: 'Next', exact: true }).last().click();
  }
  await expect(page).toHaveURL(/\/study$/);
  await page.locator('[data-tour-nav="Study"]').click();
  for (let i = 0; i < 45; i++) {
    if ((await page.locator('.product-tour').textContent())?.includes('Reveal the answer')) break;
    await page.getByRole('button', { name: 'Next', exact: true }).last().click();
  }
  await expect(page.locator('.product-tour')).toContainText('Reveal the answer');
  await page.locator('.flashcard').click();
  await expect(page.locator('.product-tour')).toContainText('Rate your recall');
  for (let i = 0; i < 45; i++) {
    if ((await page.locator('.product-tour').textContent())?.includes('Open Calendar')) break;
    await page.getByRole('button', { name: 'Next', exact: true }).last().click();
  }
  await expect(page).toHaveURL(/\/calendar$/);
  await page.locator('[data-tour-nav="Calendar"]').click();
  await expect(page.locator('.product-tour')).toContainText('Inspect a session');
  await page.locator('.task > summary').first().click();
  await expect(page.locator('.product-tour')).toContainText('Explore moving a task');
  await page.getByRole('button', { name: 'Move task', exact: true }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.locator('dialog .product-tour')).toContainText('Choose a workable day');
  await page.locator('dialog .product-tour').getByRole('button', { name: 'Next' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  for (let i = 0; i < 45; i++) {
    if ((await page.locator('.product-tour').textContent())?.includes('Open Profile')) break;
    await page.getByRole('button', { name: 'Next', exact: true }).last().click();
  }
  await expect(page).toHaveURL(/\/profile$/);
  for (let i = 0; i < 45; i++) {
    if ((await page.locator('.product-tour').textContent())?.includes('You are ready')) break;
    await page.getByRole('button', { name: 'Next', exact: true }).last().click();
  }
  await page.locator('.product-tour').getByRole('button', { name: 'Finish' }).click();
  await expect(page).toHaveURL(/\/demo$/);
  await expect(page.locator('.product-tour')).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('region', { name: 'Studyspace walkthrough' })).toHaveCount(0);
});

test('walkthrough resumes, skips a section, exits, and restarts from Help', async ({ page }) => {
  await page.goto('/demo');
  await expect(page.getByRole('region', { name: 'Studyspace walkthrough' })).toBeVisible();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.locator('.product-tour').getByRole('button', { name: 'Next' }).click();
  await page.reload();
  await expect(page.locator('.product-tour')).toContainText('Home · 3 of');
  await page.locator('.product-tour').getByRole('button', { name: 'Skip section' }).click();
  await expect(page).toHaveURL(/\/subjects$/);
  await expect(page.locator('.product-tour')).toContainText('Subjects');
  await page.locator('.product-tour').getByRole('button', { name: 'Back' }).click();
  await expect(page).toHaveURL(/\/demo$/);
  await page.keyboard.press('Escape');
  await expect(page.locator('.product-tour')).toHaveCount(0);
  await page.getByRole('button', { name: 'Tutorial help' }).click();
  await page.getByRole('button', { name: 'Start complete walkthrough' }).click();
  await expect(page.getByRole('region', { name: 'Studyspace walkthrough' })).toBeVisible();
});

test('full walkthrough stays readable and clickable on a narrow phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/demo');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.locator('.product-tour')).toBeVisible();
  await expect.poll(async () => page.locator('.product-tour').evaluate(node => getComputedStyle(node).backgroundColor)).toBe('rgb(255, 252, 248)');
  await expect.poll(async () => page.locator('.product-tour').evaluate(node => {
    const bounds = node.getBoundingClientRect();
    return bounds.left >= 0 && bounds.top >= 0 && bounds.right <= innerWidth && bounds.bottom <= innerHeight;
  })).toBe(true);
  const output = process.env.STUDY_TOUR_SCREENSHOTS;
  if (output) await page.screenshot({ path: output + '/Studyspace_Full_Walkthrough_Mobile.png' });
  await page.locator('.product-tour').getByRole('button', { name: 'Next' }).click();
  await page.locator('.product-tour').getByRole('button', { name: 'Back' }).click();
  await expect(page.locator('.product-tour')).toContainText('A useful next step');
});
