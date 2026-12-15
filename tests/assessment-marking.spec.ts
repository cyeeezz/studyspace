import { expect, test } from '@playwright/test';

// Demo written-answer marking: the shared feedback panel shows clearly labelled simulated marking from the student's
// own self-assessment, persists in the browser and never calls the personal assessment API or the AI service.
test('demo written answers show simulated, persisted marking feedback without contacting the server', async ({ page }) => {
  const personalRequests: string[] = [];
  page.on('request', request => { if (/\/account\/study\/assessments|api\.fireworks\.ai/.test(request.url())) personalRequests.push(request.url()); });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/study?subject=biology&topic=biology-1&activity=quiz');
  await expect(page.locator('.workspace')).toHaveAttribute('data-ready', 'true');
  await page.getByRole('button', { name: 'Skip all tours', exact: true }).click();
  await page.getByRole('button', { name: 'Configure quiz' }).click();
  for (const label of ['Multiple choice', 'Multiple select', 'True or false', 'Fill in the blank', 'Long answer', 'Structured question', 'Numerical answer']) {
    await page.getByRole('checkbox', { name: label, exact: true }).uncheck();
  }
  await page.getByRole('button', { name: /^Start 1 question$/ }).click();
  await expect(page.getByText('Short answer · Medium')).toBeVisible();
  await page.getByLabel('Your written response').fill('DNA in the nucleus is copied into messenger RNA, which ribosomes read.');
  await page.getByRole('button', { name: 'Check answer' }).click();
  await expect(page.getByText('Model answer', { exact: true })).toBeVisible();
  await page.getByRole('checkbox', { name: /Names DNA or genetic information/ }).check();
  await page.getByRole('checkbox', { name: /Describes messenger RNA/ }).check();
  await page.getByRole('button', { name: /Record self-assessed mark · 2/ }).click();
  const panel = page.locator('.written-feedback');
  await expect(panel.getByText('2/3 marks · Simulated marking · demo only, no AI used')).toBeVisible();
  await expect(panel.getByRole('heading', { name: 'What you did well' })).toBeVisible();
  await expect(panel.getByRole('heading', { name: 'Missing or incorrect' })).toBeVisible();
  await expect(panel.getByText(/Describes ribosomes assembling amino acids/).first()).toBeVisible();
  await panel.getByText('Marking criteria').click();
  await expect(panel.getByText(/Names DNA or genetic information in the nucleus · 1\/1/)).toBeVisible();
  await expect(panel.getByText(/not an official mark scheme/)).toBeVisible();
  await page.reload();
  await expect(page.locator('.workspace')).toHaveAttribute('data-ready', 'true');
  await expect(page.locator('.written-feedback').getByText(/2\/3 marks · Simulated marking/)).toBeVisible();
  await page.getByRole('button', { name: /Submit quiz/ }).click();
  await expect(page.getByText(/Overall score · 2\/3 marks \(includes self-assessed marks\)/)).toBeVisible();
  await expect(page.getByText('AI-assisted marking')).toHaveCount(0);
  expect(personalRequests).toEqual([]);
});
