import { expect, test } from '@playwright/test';

test('calendar ranges, mouse and keyboard details, dark appearance and dated completion', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/profile');
  await expect(page.locator('.workspace')).toHaveAttribute('data-ready', 'true');
  const heatmap = page.getByRole('region', { name: 'Study activity' });
  const day = (date: string) => heatmap.locator(`button[data-date="${date}"]`);
  const details = heatmap.locator('[aria-live="polite"]');
  await expect(heatmap.getByRole('button', { name: '6 months' })).toHaveAttribute('aria-pressed', 'true');
  await expect(heatmap.getByText('11 Jun – 10 Dec 2026')).toBeVisible();
  expect(await heatmap.locator('[data-outside="future"]').count()).toBe(3);
  await expect(heatmap.getByText('Mon', { exact: true })).toBeVisible();
  await expect(heatmap.getByText('Less', { exact: true })).toBeVisible();
  await expect(day('2026-12-10')).toHaveAttribute('aria-pressed', 'true');
  await expect(details).toContainText('4 completed activities');
  await day('2026-12-09').hover();
  await expect(details).toContainText('Wednesday, 9 December 2026');
  await expect(day('2026-12-10')).toHaveAttribute('aria-pressed', 'true');
  await day('2026-12-10').focus();
  await page.keyboard.press('ArrowLeft');
  await expect(day('2026-12-03')).toBeFocused();
  await expect(details).toContainText('Thursday, 3 December 2026');
  await page.keyboard.press('ArrowDown');
  await expect(day('2026-12-04')).toBeFocused();
  await heatmap.getByRole('button', { name: '3 months' }).click();
  await expect(heatmap.getByText('11 Sept – 10 Dec 2026')).toBeVisible();
  await expect(day('2026-06-11')).toHaveCount(0);
  await heatmap.getByRole('button', { name: '1 year' }).click();
  await expect(heatmap.getByText('11 Dec 2025 – 10 Dec 2026')).toBeVisible();
  await expect(heatmap.locator('[title="January 2026"]')).toBeAttached();
  const getFill = () => day('2026-12-10').evaluate(node => getComputedStyle(node).backgroundColor);
  const light = await getFill();
  await page.getByRole('button', { name: 'Edit appearance' }).click();
  await page.getByRole('button', { name: 'Dark', exact: true }).click();
  await expect.poll(getFill).not.toBe(light);
  await page.getByRole('button', { name: 'Light', exact: true }).click();
  await page.getByRole('button', { name: 'Close dialog' }).click();

  // Today's planner session for Memory and recall assigns notes only.
  await page.goto('/study?task=psychology-1:2026-12-10');
  await expect(page.locator('.workspace')).toHaveAttribute('data-ready', 'true');
  await page.getByRole('button', { name: 'Mark as reviewed' }).click();
  await page.getByRole('button', { name: 'View session summary' }).click();
  await page.getByRole('button', { name: 'Finish session' }).click();
  await page.getByRole('navigation').getByRole('link', { name: 'Profile' }).click();
  await expect(details).toContainText('5 completed activities');
  await expect(details).toContainText('Notes 1');
  await page.reload();
  await expect(details).toContainText('5 completed activities');
  await page.goto('/study?task=psychology-1:2026-12-10');
  await expect(page.getByText('Session complete. Your plan has been updated.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Finish session' })).toHaveCount(0);
  await page.getByRole('navigation').getByRole('link', { name: 'Profile' }).click();
  await expect(details).toContainText('5 completed activities');
  if (process.env.STUDY_SCREENSHOTS) {
    await heatmap.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${process.env.STUDY_SCREENSHOTS}/profile-desktop.png` });
  }
});

test('mobile heatmap scrolls horizontally without stretching cells and supports tap', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  try {
    await page.goto('/profile');
    await expect(page.locator('.workspace')).toHaveAttribute('data-ready', 'true');
    const heatmap = page.getByRole('region', { name: 'Study activity' });
    await heatmap.getByRole('button', { name: '1 year' }).tap();
    const day = heatmap.locator('button[data-date="2026-12-08"]');
    const cell = (await day.boundingBox())!;
    expect(cell.width).toBe(cell.height);
    const scrolling = await day.evaluate(node => {
      const viewport = node.closest('[class*="viewport"]')!;
      return { overflow: viewport.scrollWidth > viewport.clientWidth, latestVisible: viewport.scrollLeft > 0, pageFits: document.querySelector('main')!.scrollWidth <= innerWidth };
    });
    expect(scrolling).toEqual({ overflow: true, latestVisible: true, pageFits: true });
    await day.tap();
    await expect(day).toHaveAttribute('aria-pressed', 'true');
    await expect(heatmap.locator('[aria-live="polite"]')).toContainText('Tuesday, 8 December 2026');
    await heatmap.getByRole('button', { name: '6 months' }).tap();
    if (process.env.STUDY_SCREENSHOTS) {
      await heatmap.scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${process.env.STUDY_SCREENSHOTS}/profile-mobile.png` });
    }
  } finally { await page.close(); }
});
