import { expect, test } from 'vitest';
import { assess, answersReady, maxMarks, numberValue, objectiveMarks, summariseQuiz } from '../src/lib/assessment';
import { quizBank, withLegacyResponses } from '../src/lib/quiz-bank';

import { learningResource } from '../src/lib/resources';

const bank = quizBank(learningResource('maths', 'maths-1')!);

test('the maths fixture spans eight formats and applies exact sets, blanks, tolerances and safe unit conversion', () => {
  expect(new Set(bank.map(question => question.type)).size).toBe(8);
  const select = bank.find(question => question.type === 'multiple-select')!;
  if (select.type === 'structured') throw Error('Expected a leaf question');
  expect(objectiveMarks(select, ['root', 'factor'])).toBe(2);
  expect(objectiveMarks(select, ['root', 'factor', 'negative'])).toBe(0);
  const blank = bank.find(question => question.type === 'blank')!;
  expect(objectiveMarks(blank, [' 2.0 ', '3'])).toBe(2);
  expect(objectiveMarks(blank, ['1 + 1', '3'])).toBe(0);
  const numeric = bank.find(question => question.type === 'numeric')!;
  expect(objectiveMarks(numeric, ['2e2', 'cm'])).toBe(2);
  expect(objectiveMarks(numeric, ['2.005', 'm'])).toBe(2);
  expect(objectiveMarks(numeric, ['2.0051', 'm'])).toBe(0);
  expect(answersReady(numeric, ['2', 'inches'])).toBe(false);
  expect(['2*100', 'Infinity', 'NaN', '1e400', '2;alert(1)'].map(numberValue)).toEqual(Array(5).fill(undefined));
});

test('structured parts use weighted marks and keep written work pending until marked', () => {
  const question = bank.find(item => item.type === 'structured')!;
  const responses = { 'projectile-a': ['4e3', 'ms'], 'projectile-b': 'The ball has just been launched.' };
  const long = bank.find(item => item.type === 'long')!;
  expect(maxMarks(question)).toBe(4);
  expect(assess(question, { responses })).toEqual({ automatic: 2, written: 0, pending: 2, maximum: 4, incorrect: false });
  expect(summariseQuiz([question, long], { responses, selfAssessment: { 'projectile-b': ['1', '1', '99'] } })).toEqual({ automatic: 2, written: 1, pending: 0, maximum: 10 });
  expect(assess(question, { responses, selfAssessment: { 'projectile-b': [] } }).pending).toBe(0);
  expect(withLegacyResponses({ id: 1, submitted: true, answers: { q1: { choice: 2, checked: true } } }).responses).toEqual({ q1: '2' });
});
