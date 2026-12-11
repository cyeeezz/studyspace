import { expect, test, type Page } from '@playwright/test';

const quizUrl = '/study?subject=maths&topic=maths-1&activity=quiz';
async function capture(page: Page, name: string) {
  if (process.env.STUDY_SCREENSHOTS) await page.screenshot({ path: `${process.env.STUDY_SCREENSHOTS}/${name}.png` });
}
async function ready(page: Page) { await expect(page.locator('.workspace')).toHaveAttribute('data-ready', 'true'); }
async function next(page: Page) {
  await page.getByRole('button', { name: 'Check answer' }).click();
  await page.getByRole('button', { name: 'Next question' }).click();
}

test('configured practice covers all eight formats and separates automatic, written and pending marks', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(quizUrl); await ready(page);
  await page.getByRole('button', { name: 'Configure quiz' }).click();
  await page.getByLabel('Number of questions').fill('8');
  await capture(page, 'quiz-configuration');
  await page.getByRole('button', { name: 'Start 8 questions' }).click();
  await page.getByRole('radio', { name: 'x = 2 or 3', exact: true }).check();
  await capture(page, 'quiz-multiple-choice');
  await next(page);
  await page.getByRole('checkbox', { name: '(x − 2)(x − 3) is a factorisation' }).check();
  await page.getByRole('checkbox', { name: '3 is a root', exact: true }).check();
  await capture(page, 'quiz-multiple-select');
  await next(page);
  await page.getByRole('radio', { name: 'False' }).check();
  await capture(page, 'quiz-true-false');
  await next(page);
  await page.getByLabel('Smaller number').fill('2.0');
  await page.getByLabel('Larger number').fill('3');
  await capture(page, 'quiz-fill-blanks');
  await next(page);
  await page.getByLabel('Your written response').fill('At least one factor is zero.');
  await capture(page, 'quiz-short-answer');
  await page.getByRole('button', { name: 'Check answer' }).click();
  await expect(page.getByText('Model answer', { exact: true })).toBeVisible();
  await page.getByRole('checkbox', { name: /States that at least one factor/ }).check();
  await page.getByRole('button', { name: /Record self-assessed mark · 1/ }).click();
  await capture(page, 'quiz-written-rubric');
  await page.getByRole('button', { name: 'Next question' }).click();
  await page.getByLabel('Your written response').fill('Check a is not zero and inputs are finite. Then use the sign of the discriminant.');
  await expect(page.getByText(/16 words/)).toBeVisible();
  await capture(page, 'quiz-long-answer');
  await next(page);
  await page.getByLabel('Numerical value').fill('4e3');
  await page.getByLabel('Unit', { exact: true }).selectOption('ms');
  await page.getByLabel('Your written response').fill('Time zero is the launch.');
  await page.reload(); await ready(page);
  await expect(page.getByLabel('Numerical value')).toHaveValue('4e3');
  await expect(page.getByLabel('Your written response')).toHaveValue('Time zero is the launch.');
  await capture(page, 'quiz-structured');
  await next(page);
  await page.getByLabel('Numerical value').fill('2e2');
  await page.getByLabel('Unit', { exact: true }).selectOption('cm');
  await capture(page, 'quiz-numerical');
  await page.getByRole('button', { name: 'Check answer' }).click();
  await page.getByRole('button', { name: 'Submit quiz' }).click();
  await expect(page.getByText(/8 written marks are pending/)).toBeVisible();
  await expect(page.getByText(/Overall score/)).toHaveCount(0);
  await page.getByRole('heading', { name: 'Quiz results' }).evaluate(node => node.scrollIntoView({ block: 'start' }));
  await capture(page, 'quiz-mixed-results-pending');
  await page.locator('summary').filter({ hasText: 'Describe an algorithm' }).click();
  await page.getByRole('checkbox', { name: /Checks numeric input/ }).check();
  await page.getByRole('button', { name: /Record self-assessed mark · 2\/6/ }).click();
  await page.locator('summary').filter({ hasText: 'A model gives the height' }).click();
  await page.getByRole('checkbox', { name: /Identifies t = 0 as launch/ }).check();
  await page.getByRole('button', { name: /Record self-assessed mark · 1\/2/ }).click();
  await expect(page.getByText(/Overall score · 14\/20 marks/)).toBeVisible();
  await page.getByRole('heading', { name: 'Quiz results' }).evaluate(node => node.scrollIntoView({ block: 'start' }));
  await capture(page, 'quiz-mixed-results');
  await page.reload(); await ready(page);
  await expect(page.getByText(/Overall score · 14\/20 marks/)).toBeVisible();
});

test('exam drafts resume, hide answers and require confirmation before incomplete submission', async ({ page }) => {
  await page.goto(quizUrl); await ready(page);
  await page.getByRole('button', { name: 'Configure quiz' }).click();
  await page.getByLabel('Number of questions').fill('30');
  await expect(page.getByText(/cannot fill the requested count/)).toBeVisible();
  await page.getByLabel('Number of questions').fill('5');
  await page.getByLabel('Quiz mode').selectOption('Exam');
  await page.getByRole('button', { name: 'Start 5 questions' }).click();
  await page.getByRole('radio', { name: 'x = 2 or 3', exact: true }).check();
  await page.getByRole('button', { name: 'Question 5, unanswered' }).click();
  await page.getByLabel('Your written response').fill('Each factor provides one candidate root.');
  await page.reload(); await ready(page);
  await expect(page.getByLabel('Your written response')).toHaveValue('Each factor provides one candidate root.');
  await expect(page.getByText('Model answer', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Check answer' })).toHaveCount(0);
  await capture(page, 'quiz-exam-draft');
  await page.getByRole('button', { name: 'Question 1, answered' }).click();
  await expect(page.getByRole('radio', { name: 'x = 2 or 3', exact: true })).toBeChecked();
  await page.getByRole('button', { name: 'Submit quiz' }).click();
  await expect(page.getByRole('dialog')).toContainText('3 unanswered questions');
  await page.getByRole('button', { name: 'Submit exam' }).click();
  await expect(page.getByText(/2 written marks are pending/)).toBeVisible();
  await page.locator('summary').filter({ hasText: 'Explain why setting both' }).click();
  await expect(page.getByText('Model answer', { exact: true })).toBeVisible();
  await expect(page.getByText(/Each factor provides one candidate root/)).toBeVisible();
  await page.getByRole('button', { name: 'Retry quiz' }).click();
  await expect(page.getByRole('radio', { name: 'x = 2 or 3', exact: true })).not.toBeChecked();
  await page.getByLabel('Saved attempts').selectOption('1');
  await expect(page.getByRole('heading', { name: 'Quiz results' })).toBeVisible();
});

test('expanded map, inspector and list preserve the viewport; touch pinch zooms', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  try {
    await page.goto('/subjects'); await ready(page);
    await page.getByRole('button', { name: 'Knowledge Map' }).tap();
    await page.getByRole('button', { name: 'Expand map' }).tap();
    await expect(page.getByRole('button', { name: 'Exit expanded map' })).toBeVisible();
    const view = page.locator('.react-flow__viewport');
    await page.locator('.map').scrollIntoViewIfNeeded();
    const target = (await page.locator('.map').boundingBox())!;
    const cdp = await context.newCDPSession(page);
    const current = await view.evaluate(node => node.style.transform);
    const point = (x: number, y: number, id: number) => ({ x: target.x + x, y: target.y + y, id });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point(115, 110, 1), point(175, 110, 2)] });
    for (const offset of [10, 20, 35, 50]) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point(115 - offset, 110, 1), point(175 + offset, 110, 2)] });
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(() => view.evaluate(node => node.style.transform)).not.toBe(current);
    await capture(page, 'graph-pinch-mobile');
    await page.getByRole('button', { name: 'Fit graph to viewport' }).tap();
    const transformed = await view.evaluate(node => node.style.transform);
    await page.locator('.react-flow__node').filter({ hasText: 'Cell structure' }).tap();
    await capture(page, 'graph-expanded-mobile');
    await page.getByRole('button', { name: 'Hide details' }).tap();
    await expect.poll(() => view.evaluate(node => node.style.transform)).toBe(transformed);
    await page.getByRole('button', { name: 'List', exact: true }).tap();
    await page.getByRole('button', { name: 'Canvas', exact: true }).tap();
    await expect.poll(() => view.evaluate(node => node.style.transform)).toBe(transformed);
    await page.getByRole('button', { name: 'Exit expanded map' }).tap();
    await expect.poll(() => view.evaluate(node => node.style.transform)).toBe(transformed);
  } finally { await context.close(); }
});

test('submitting a guided mixed quiz completes the activity while written marks remain pending', async ({ page }) => {
  // The planner schedules Functions (flashcards, then its curated mixed-format quiz) for the next study day.
  const task = 'maths-2:2026-12-11';
  await page.goto(`/study?task=${task}`); await ready(page);
  for (const rating of ['Good', 'Good', 'Good']) {
    await page.getByRole('button', { name: /Reveal answer/ }).click();
    await page.getByRole('button', { name: rating, exact: true }).click();
  }
  await page.getByRole('button', { name: 'Continue to quiz' }).click();
  await page.getByLabel('Numerical value').fill('14');
  await next(page);
  await page.getByLabel('Your written response').fill('Every real input gives one output when squared.');
  await next(page);
  await page.getByRole('radio', { name: '7', exact: true }).check();
  await page.getByRole('button', { name: 'Check answer' }).click();
  await page.getByRole('button', { name: 'Submit quiz' }).click();
  await expect(page.getByText(/2 written marks are pending/)).toBeVisible();
  await expect(page.getByRole('progressbar', { name: 'Session progress' })).toHaveAttribute('aria-valuenow', '100');
  await page.getByRole('button', { name: 'View session summary' }).click();
  await expect(page.getByText(/3 automatic, 0 self-assessed \/ 5 marks · 2 pending/)).toBeVisible();
  await page.getByRole('button', { name: 'Finish session' }).click();
  await page.reload(); await ready(page);
  await expect(page.getByRole('button', { name: 'Finish session' })).toHaveCount(0);
  const demo = await page.evaluate(() => JSON.parse(localStorage.getItem('study-workspace-demo-v2')!));
  expect(demo.quizzes).toBe(9);
  expect(demo.tasks.find((item: { id: string }) => item.id === task).done).toBe(true);
});

test('desktop wheel zoom anchors to the cursor and connected edges move before the drag is saved', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/subjects'); await ready(page);
  await page.getByRole('button', { name: 'Knowledge Map' }).click();
  const pane = page.locator('.map');
  await pane.scrollIntoViewIfNeeded();
  const view = page.locator('.react-flow__viewport');
  const transform = () => view.evaluate(node => {
    const matrix = new DOMMatrix(getComputedStyle(node).transform);
    return { x: matrix.e, y: matrix.f, zoom: matrix.a };
  });
  const box = (await page.locator('.react-flow').boundingBox())!;
  const point = { x: box.width * 0.72, y: box.height * 0.28 };
  const before = await transform();
  await page.mouse.move(box.x + point.x, box.y + point.y);
  await page.mouse.wheel(0, -130);
  await expect.poll(async () => (await transform()).zoom).toBeGreaterThan(before.zoom);
  const zoomed = await transform();
  expect(Math.abs((point.x - before.x) / before.zoom - (point.x - zoomed.x) / zoomed.zoom)).toBeLessThan(1);
  expect(Math.abs((point.y - before.y) / before.zoom - (point.y - zoomed.y) / zoomed.zoom)).toBeLessThan(1);
  const node = page.locator('.react-flow__node').filter({ hasText: 'Cell structure' });
  await node.click();
  await expect.poll(transform).toEqual(zoomed);
  await capture(page, 'graph-selected-desktop');
  const path = page.locator('.react-flow__edge-path').first();
  const pathBefore = await path.getAttribute('d');
  const stored = () => page.evaluate(() => localStorage.getItem('study-workspace-demo-v2'));
  const storageBefore = await stored();
  const item = (await node.boundingBox())!;
  await page.mouse.move(item.x + item.width / 2, item.y + item.height / 2);
  await page.mouse.down();
  await page.mouse.move(item.x + item.width / 2 + 25, item.y + item.height / 2 + 35, { steps: 8 });
  await expect.poll(() => path.getAttribute('d')).not.toBe(pathBefore);
  expect(await stored()).toBe(storageBefore);
  await page.mouse.up();
  await expect.poll(stored).not.toBe(storageBefore);
  await page.getByRole('button', { name: 'Expand map' }).click();
  await expect.poll(transform).toEqual(zoomed);
  await capture(page, 'graph-expanded-desktop');
});
