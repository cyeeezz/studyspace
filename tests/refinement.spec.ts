import { expect, test, type Page } from '@playwright/test';

async function ready(page: Page) {
  await expect(page.locator('.workspace')).toHaveAttribute('data-ready', 'true');
}
async function capture(page: Page, name: string) {
  if (process.env.STUDY_SCREENSHOTS) await page.screenshot({ path: `${process.env.STUDY_SCREENSHOTS}/${name}.png` });
}
async function openGraph(page: Page) {
  await page.goto('/subjects');
  await ready(page);
  await page.getByRole('button', { name: 'Knowledge Map' }).click();
  await expect(page.locator('.react-flow__node')).toHaveCount(3);
}
const nav = (page: Page, name: string) => page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('link', { name, exact: true });

test('guided study follows the planner session through three cards and a quiz, then finishes once', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/demo');
  await ready(page);
  // The demo plan comes from the adaptive planner: today's first session is Differentiation (flashcards, then quiz).
  await page.getByRole('link', { name: 'Continue studying' }).click();
  const sessionProgress = page.getByRole('progressbar', { name: 'Session progress' });
  await expect(sessionProgress).toHaveAttribute('aria-valuenow', '0');
  await expect(page.getByRole('button', { name: 'Finish session' })).toHaveCount(0);
  await page.getByRole('button', { name: /Reveal answer/ }).click();
  await capture(page, 'study-flashcards');
  await page.getByRole('button', { name: 'Good', exact: true }).click();
  await expect(page.getByText(/Card 2 of 3/)).toBeVisible();
  await page.reload();
  await ready(page);
  await expect(page.getByText(/Card 2 of 3/)).toBeVisible();
  await page.getByRole('button', { name: /Reveal answer/ }).click();
  await page.getByRole('button', { name: 'Again', exact: true }).click();
  await expect(page.getByText(/Card 3 of 3/)).toBeVisible();
  await page.getByRole('button', { name: /Reveal answer/ }).click();
  await page.getByRole('button', { name: 'Easy', exact: true }).click();
  await expect(page.getByText(/Review complete.*1 marked for future review/)).toBeVisible();
  await expect(sessionProgress).toHaveAttribute('aria-valuenow', '50');
  await page.getByRole('button', { name: 'Continue to quiz' }).click();
  await page.getByRole('radio', { name: '3x²', exact: true }).check();
  await page.getByRole('button', { name: 'Check answer' }).click();
  await expect(page.getByRole('radio', { name: '3x²', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Next question' }).click();
  await page.getByRole('radio', { name: 'The average of all outputs' }).check();
  await page.reload();
  await ready(page);
  await expect(page.getByText(/Question 2 of 3/)).toBeVisible();
  await expect(page.getByRole('radio', { name: 'The average of all outputs' })).toBeChecked();
  await page.getByRole('button', { name: 'Check answer' }).click();
  await expect(page.getByText(/^Incorrect\./)).toBeVisible();
  await capture(page, 'study-quiz');
  await page.getByRole('button', { name: 'Next question' }).click();
  await page.getByRole('radio', { name: '2x', exact: true }).check();
  await page.getByRole('button', { name: 'Check answer' }).click();
  await page.getByRole('button', { name: 'Submit quiz' }).click();
  await expect(page.getByText('2 of 3 correct · 67%')).toBeVisible();
  await page.getByRole('button', { name: 'Review incorrect answers' }).click();
  await expect(page.getByText(/Your answer · The average of all outputs/)).toBeVisible();
  await expect(sessionProgress).toHaveAttribute('aria-valuenow', '100');
  await page.getByRole('button', { name: 'View session summary' }).click();
  await expect(page.getByText('3 flashcards reviewed.')).toBeVisible();
  await page.getByRole('button', { name: 'Finish session' }).click();
  await expect(page.getByText(/Session complete. Your plan has been updated/)).toBeVisible();
  await capture(page, 'study-summary');
  await nav(page, 'Home').click();
  await expect(page.getByText(/2 of \d+ tasks complete/)).toBeVisible();
  await nav(page, 'Calendar').click();
  await expect(page.locator('summary').filter({ hasText: 'Differentiation' }).filter({ hasText: 'Done' })).toHaveCount(1);
  await page.goto('/study?task=maths-3:2026-12-10');
  await ready(page);
  await expect(page.getByText(/Session complete. Your plan has been updated/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Finish session' })).toHaveCount(0);
  await nav(page, 'Profile').click();
  await expect(page.locator('.metric').filter({ hasText: 'Demo sessions finished' })).toHaveText(/Demo sessions finished1/);
  await expect(page.locator('.metric').filter({ hasText: 'Flashcard reviews' })).toHaveText(/Flashcard reviews45/);
  await expect(page.locator('.metric').filter({ hasText: 'Quizzes completed' })).toHaveText(/Quizzes completed9/);
});

test('free study stays independent and a quiz retry gets its own attempt', async ({ page }) => {
  await page.goto('/study?subject=maths&topic=maths-1&activity=quiz');
  await ready(page);
  for (const [index, answer] of ['x = 2 or 3', 'At least one factor must be zero', '−2 and −3'].entries()) {
    await page.getByRole('radio', { name: answer, exact: true }).check();
    await page.getByRole('button', { name: 'Check answer' }).click();
    if (index < 2) await page.getByRole('button', { name: 'Next question' }).click();
  }
  await page.getByRole('button', { name: 'Submit quiz' }).click();
  await expect(page.getByText('3 of 3 correct · 100%')).toBeVisible();
  await page.getByRole('button', { name: 'Retry quiz' }).click();
  await expect(page.getByText(/Question 1 of 3 · Attempt 2/)).toBeVisible();
  await nav(page, 'Home').click();
  await expect(page.getByText('1 of 3 tasks complete')).toBeVisible();
  await page.getByRole('link', { name: 'Continue studying' }).click();
  await expect(page.getByRole('progressbar', { name: 'Session progress' })).toHaveAttribute('aria-valuenow', '0');
});

test('map highlights relationships, pans, zooms, fits, persists drag and links to study', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openGraph(page);
  const node = page.locator('.react-flow__node').filter({ hasText: 'Cell structure' });
  await node.focus();
  await page.keyboard.press('Enter');
  await expect(node).toHaveClass(/selected/);
  await expect(page.locator('.node-connected')).toHaveCount(2);
  await expect(page.locator('.react-flow__edge')).toHaveCount(2);
  await expect(page.locator('.graph-inspector').getByRole('heading', { name: 'Cell structure' })).toBeVisible();
  await page.locator('.map').scrollIntoViewIfNeeded();
  await capture(page, 'knowledge-map-selected-1440');
  const viewport = page.locator('.react-flow__viewport');
  const initialTransform = await viewport.evaluate(element => element.style.transform);
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect.poll(() => viewport.evaluate(element => element.style.transform)).not.toBe(initialTransform);
  const zoomed = await viewport.evaluate(element => element.style.transform);
  const map = (await page.locator('.map').boundingBox())!;
  await page.mouse.move(map.x + map.width - 25, map.y + map.height - 30);
  await page.mouse.down();
  await page.mouse.move(map.x + map.width - 85, map.y + map.height - 65, { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => viewport.evaluate(element => element.style.transform)).not.toBe(zoomed);
  await page.getByRole('button', { name: 'Reset graph view' }).click();
  await expect.poll(() => viewport.evaluate(element => element.style.transform)).toContain('scale(0.9)');
  await page.getByRole('button', { name: 'Fit graph to viewport' }).click();
  await expect.poll(() => viewport.evaluate(element => element.style.transform)).not.toContain('scale(0.9)');
  const box = (await node.boundingBox())!;
  const position = await node.evaluate(element => element.style.transform);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 33, box.y + box.height / 2 + 45, { steps: 7 });
  await page.mouse.up();
  const dragged = await node.evaluate(element => element.style.transform);
  expect(dragged).not.toBe(position);
  await openGraph(page);
  await expect.poll(() => node.evaluate(element => element.style.transform)).toBe(dragged);
  await page.getByLabel('Relationships', { exact: true }).selectOption('related');
  await expect(page.locator('.react-flow__edge')).toHaveCount(1);
  // Mastery filters use the same states as the node labels: the engine estimates biology's sample topics at 66%, 66% and 50%.
  await page.getByLabel('Mastery', { exact: true }).selectOption('developing');
  await expect(page.locator('.react-flow__node')).toHaveCount(1);
  await expect(page.locator('.react-flow__node').first()).toContainText('50% · sample');
  await page.getByLabel('Mastery', { exact: true }).selectOption('all');
  await page.getByLabel('Topic search').fill('membranes');
  await expect(page.locator('.react-flow__node')).toHaveCount(1);
  await page.getByRole('button', { name: 'List', exact: true }).click();
  await page.getByRole('button', { name: 'Cell membranes', exact: true }).click();
  await expect(page.getByText('Prerequisites', { exact: true }).last()).toBeVisible();
  await page.locator('.graph-inspector').getByRole('link', { name: 'Flashcards' }).click();
  await expect(page.getByRole('heading', { name: 'Cell membranes' })).toBeVisible();
  await expect(page.getByText(/Card 1 of 3/)).toBeVisible();
});

test('map validates edits and has a collapsible inspector on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openGraph(page);
  await page.locator('.react-flow__node').filter({ hasText: 'Cell structure' }).click();
  await expect(page.locator('.graph-inspector').getByRole('heading', { name: 'Cell structure' })).toBeVisible();
  await page.getByRole('button', { name: 'Hide details' }).click();
  await expect(page.locator('.graph-inspector').getByRole('heading', { name: 'Cell structure' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Show details' }).click();
  await capture(page, 'knowledge-map-selected-390');
  await page.locator('.graph-inspector').getByRole('heading', { name: 'Cell structure' }).scrollIntoViewIfNeeded();
  await capture(page, 'knowledge-map-inspector-390');
  // Relationship editing happens in Edit mode, with lists as the alternative to dragging between handles.
  await page.locator('.graph-workspace').getByRole('button', { name: 'Edit', exact: true }).click();
  const relations = page.getByLabel('Relationship editor');
  await relations.getByLabel('To topic').selectOption('biology-1');
  await relations.getByRole('button', { name: 'Add relationship' }).click();
  await expect(relations.getByText('A topic cannot connect to itself.')).toBeVisible();
  await relations.getByLabel('To topic').selectOption('biology-2');
  await relations.getByRole('button', { name: 'Add relationship' }).click();
  await expect(relations.getByText('This relationship already exists.')).toBeVisible();
  await relations.getByLabel('From topic').selectOption('biology-2');
  await relations.getByLabel('To topic').selectOption('biology-1');
  await relations.getByRole('button', { name: 'Add relationship' }).click();
  await expect(relations.getByText('This prerequisite would create a cycle.')).toBeVisible();
  await relations.getByLabel('Relationship type').first().selectOption('related');
  await relations.getByRole('button', { name: 'Add relationship' }).click();
  await expect(page.locator('.react-flow__edge')).toHaveCount(3);
  await relations.getByRole('button', { name: 'Select relationship: Cell structure is a prerequisite for Cell membranes' }).click();
  await relations.getByRole('button', { name: 'Reverse direction' }).click();
  await expect(relations.getByText('Cell membranes is a prerequisite for Cell structure', { exact: true })).toBeVisible();
  await expect(relations.getByText('3 unsaved changes')).toBeVisible();
  // Leaving Edit mode with unsaved changes is refused until they are saved or discarded.
  await page.locator('.graph-workspace').getByRole('button', { name: 'View', exact: true }).click();
  await expect(relations.getByText('Save or discard your relationship changes first.')).toBeVisible();
  await relations.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Relationship changes saved.')).toBeVisible();
  await page.locator('.react-flow__node').filter({ hasText: 'Cell structure' }).click();
  await page.getByRole('button', { name: 'Rename topic' }).click();
  await page.getByLabel('Topic name').fill('Membrane transport');
  await page.getByRole('button', { name: 'Save topic' }).click();
  await page.getByRole('button', { name: 'Add topic' }).click();
  await page.getByLabel('Topic name').fill('Cell signalling');
  await page.getByRole('button', { name: 'Save topic' }).click();
  await expect(page.locator('.react-flow__node')).toHaveCount(4);
  await page.reload();
  await ready(page);
  await page.getByRole('button', { name: 'Knowledge Map' }).click();
  await expect(page.locator('.react-flow__edge')).toHaveCount(3);
  await expect(page.locator('.react-flow__node').filter({ hasText: 'Membrane transport' })).toHaveCount(1);
  await page.getByRole('button', { name: 'List', exact: true }).click();
  await page.getByRole('button', { name: 'Cell signalling', exact: true }).click();
  await page.getByRole('button', { name: 'Remove topic' }).click();
  await page.getByRole('button', { name: 'Confirm removal' }).click();
  await expect(page.getByRole('button', { name: 'Cell signalling', exact: true })).toHaveCount(0);
  await page.locator('.graph-workspace').getByRole('button', { name: 'Edit', exact: true }).click();
  await relations.getByRole('button', { name: 'Select relationship: Membrane transport and Photosynthesis are related' }).click();
  await relations.getByRole('button', { name: 'Remove…' }).click();
  await relations.getByRole('button', { name: 'Remove relationship' }).click();
  await relations.getByRole('button', { name: 'Save changes' }).click();
  await page.getByRole('button', { name: 'Canvas', exact: true }).click();
  await expect(page.locator('.react-flow__edge')).toHaveCount(2);
  expect(await page.locator('main').evaluate(element => element.scrollWidth)).toBeLessThanOrEqual(390);
});
