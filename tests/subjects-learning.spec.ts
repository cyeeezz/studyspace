import { expect, test } from '@playwright/test';

for (const [subject, topic, note, question, answer] of [
  ['biology', 'biology-1', 'Ribosomes build proteins', 'Which structure stores most', 'Nucleus'],
  ['maths', 'maths-1', 'When the product is zero', 'Which pair solves', 'x = 2 or 3'],
  ['physics', 'physics-1', '12 N on a 3 kg cart', 'What happens to the acceleration', 'It doubles'],
  ['computing', 'computing-2', 'Binary search compares', 'What requirement makes it safe', 'The list is sorted'],
]) {
  test(`${subject} loads its topic’s notes, advances its cards and resumes its quiz`, async ({ page }) => {
    await page.goto(`/study?subject=${subject}&topic=${topic}&activity=notes`);
    await expect(page.locator('.workspace')).toHaveAttribute('data-ready', 'true');
    await expect(page.getByText(note, { exact: false })).toBeVisible();
    if (subject === 'computing') await expect(page.locator('pre code')).toContainText('def binary_search');
    await page.getByRole('button', { name: /Mark as reviewed/ }).click();
    await page.getByRole('button', { name: /^Flashcards/ }).click();
    const card = page.getByRole('button', { name: /Card 1 of 3/ });
    await expect(card).toContainText(question);
    await card.click();
    await expect(card).toContainText(answer);
    await page.getByRole('button', { name: 'Good', exact: true }).click();
    await expect(page.getByRole('button', { name: /Card 2 of 3/ })).toBeVisible();
    await page.getByRole('button', { name: /^Quiz/ }).click();
    await page.getByRole('radio', { name: answer, exact: true }).check();
    await expect(page.getByRole('heading', { name: new RegExp(question) })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('button', { name: /^Notes Completed/ })).toBeVisible();
    await page.getByRole('button', { name: /^Quiz/ }).click();
    await expect(page.getByRole('radio', { name: answer, exact: true })).toBeChecked();
  });
}

test('cross-subject configuration saves under the destination topic and empty subjects stay empty', async ({ page }) => {
  await page.goto('/study?subject=maths&topic=maths-1&activity=quiz');
  await expect(page.locator('.workspace')).toHaveAttribute('data-ready', 'true');
  await page.getByRole('button', { name: 'Configure quiz' }).click();
  await page.getByLabel('Quiz subject').selectOption('physics');
  await page.getByLabel('Number of questions').fill('2');
  await page.getByLabel('Quiz mode').selectOption('Diagnostic');
  await page.getByRole('button', { name: 'Start 2 questions' }).click();
  await expect(page).toHaveURL(/subject=physics&topic=physics-1/);
  await expect(page.getByRole('heading', { name: 'Sample diagnostic' })).toBeVisible();
  await page.getByRole('radio', { name: 'It doubles' }).check();
  await page.getByRole('button', { name: 'Check answer' }).click();
  await page.getByRole('button', { name: 'Next question' }).click();
  await page.getByLabel('Numerical value').fill('4');
  await page.getByLabel('Your written response').fill('To the right, because the net force points right.');
  await page.getByRole('button', { name: 'Check answer' }).click();
  await page.getByRole('button', { name: 'Submit quiz' }).click();
  await expect(page.getByText(/2 written marks are pending/)).toBeVisible();
  await page.goto('/study?subject=maths&topic=maths-1&activity=quiz');
  await expect(page.getByRole('heading', { name: 'Practice quiz' })).toBeVisible();
  await page.goto('/subjects');
  await page.getByRole('button', { name: 'Add subject' }).click();
  await page.getByLabel('Subject name').fill('History');
  await page.getByRole('button', { name: 'Save subject' }).click();
  await page.getByRole('button', { name: 'Study', exact: true }).click();
  await page.getByRole('link', { name: 'Open subject study' }).click();
  await expect(page.getByText(/No learning materials for this selection/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Compiled notes' })).toHaveCount(0);
});

test('Computer Science map opens the selected topic and offers a mixed binary-search quiz', async ({ page }) => {
  await page.goto('/subjects');
  await expect(page.locator('.workspace')).toHaveAttribute('data-ready', 'true');
  await page.getByRole('button', { name: /Computer Science/ }).click();
  await page.getByRole('button', { name: 'Knowledge Map' }).click();
  await page.getByRole('button', { name: 'List', exact: true }).click();
  await page.getByRole('button', { name: 'Binary search', exact: true }).click();
  await page.getByRole('link', { name: 'Quiz', exact: true }).click();
  await expect(page).toHaveURL(/subject=computing&topic=computing-2/);
  await page.getByRole('button', { name: 'Configure quiz' }).click();
  await page.getByLabel('Number of questions').fill('2');
  await page.getByRole('button', { name: 'Start 2 questions' }).click();
  await page.getByRole('radio', { name: 'The list is sorted' }).check();
  await page.getByRole('button', { name: 'Check answer' }).click();
  await page.getByRole('button', { name: 'Next question' }).click();
  await page.getByLabel('Numerical value').fill('3');
  await page.getByLabel('Your written response').fill('The search moves the lower bound to 4, then reduces the upper bound to 4.');
  await page.getByRole('button', { name: 'Check answer' }).click();
  await page.getByRole('button', { name: 'Submit quiz' }).click();
  await expect(page.getByText(/3 written marks are pending/)).toBeVisible();
});
