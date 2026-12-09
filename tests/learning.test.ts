import { expect, test } from 'vitest';
import { initial } from '../src/lib/demo';
import { relationshipError, seedGraph } from '../src/lib/graph';
import { applyProgress, canSubmit, finishSession, getCards, getQuestions } from '../src/lib/learning';

test('finish requires each assigned activity and is idempotent', () => {
  expect(finishSession(initial, 'quadratic')).toBe(initial);
  const questions = getQuestions('Quadratic equations');
  const prepared = applyProgress(initial, 'quadratic', previous => ({
    ...previous, notesReviewed: true,
    cardRatings: Object.fromEntries(getCards(questions).map(card => [card.id, 'Good'])),
    attempts: [{ id: 1, submitted: true, answers: Object.fromEntries(questions.map(question => [question.id, { checked: true, choice: question.answer }])) }],
  }));
  expect(prepared.reviews - initial.reviews).toBe(3);
  expect(finishSession(prepared, 'quadratic').tasks.find(task => task.id === 'quadratic')?.done).toBe(true);
  const finished = finishSession(prepared, 'quadratic');
  expect(finishSession(finished, 'quadratic')).toBe(finished);
  expect(canSubmit({ id: 1, submitted: false, answers: {} }, questions)).toBe(false);
});

test('related connections are symmetric and prerequisites are acyclic', () => {
  const graph = seedGraph(initial.subjects[0]);
  expect(relationshipError(graph, { source: 'biology-3', target: 'biology-1', kind: 'related' })).toMatch(/already exists/);
  expect(relationshipError(graph, { source: 'biology-2', target: 'biology-1', kind: 'prerequisite' })).toMatch(/cycle/);
  expect(relationshipError(graph, { source: 'biology-2', target: 'biology-3', kind: 'prerequisite' })).toBe('');
});
