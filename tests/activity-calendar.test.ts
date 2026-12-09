import { expect, test } from 'vitest';
import { activityCalendar, demoActivityByDate, intensity } from '../src/lib/activity-calendar';
import { demoDay, fromKey, initial } from '../src/lib/demo';
import { applyProgress, getCards, getQuestions } from '../src/lib/learning';

test('ranges use actual dates, Monday columns and correctly placed month labels', () => {
  for (const [months, start, columnCount] of [[3, '2026-09-11', 14], [6, '2026-06-11', 27], [12, '2025-12-11', 53]] as const) {
    const calendar = activityCalendar(demoDay, months);
    expect(calendar.start).toBe(start);
    expect(calendar.weeks).toHaveLength(columnCount);
    for (const week of calendar.weeks) {
      expect(week.map(day => fromKey(day).getDay())).toEqual([1, 2, 3, 4, 5, 6, 0]);
    }
    expect(calendar.weeks.at(-1)).toEqual(['2026-12-07', '2026-12-08', '2026-12-09', demoDay, '2026-12-11', '2026-12-12', '2026-12-13']);
    const december = calendar.labels.find(label => label.name === 'December 2026')!;
    expect(calendar.weeks[december.column - 1]).toContain('2026-12-01');
    if (months === 12) {
      const january = calendar.labels.find(label => label.name === 'January 2026')!;
      expect(calendar.weeks[january.column - 1]).toContain('2026-01-01');
    }
  }
  expect(activityCalendar('2024-05-31', 3).start).toBe('2024-03-01');
});

test('intensity caps at four and completion is counted once per activity', () => {
  expect([0, 1, 2, 3, 4, 8].map(intensity)).toEqual([0, 1, 2, 3, 4, 4]);
  const questions = getQuestions('Quadratic equations');
  const cards = getCards(questions);
  const withNotes = applyProgress(initial, 'quadratic', previous => ({ ...previous, notesReviewed: true, cardRatings: { [cards[0].id]: 'Good' } }));
  const baseline = demoActivityByDate(initial).get(demoDay)!.total;
  expect(demoActivityByDate(withNotes).get(demoDay)).toMatchObject({ total: baseline + 1, breakdown: { Notes: 1 } });
  const answers = Object.fromEntries(questions.map(question => [question.id, { choice: question.answer, checked: true }]));
  const finished = applyProgress(withNotes, 'quadratic', previous => ({
    ...previous, finished: true,
    cardRatings: Object.fromEntries(cards.map(card => [card.id, 'Good'])),
    attempts: [{ id: 1, answers, submitted: true }, { id: 2, answers, submitted: true }],
  }));
  expect(demoActivityByDate(finished).get(demoDay)).toMatchObject({ total: baseline + 3, breakdown: { Notes: 1, Flashcards: 1, Quiz: 1 } });
  expect(demoActivityByDate(finished).has('2026-12-11')).toBe(false);
  const free = applyProgress(initial, 'free:biology:biology-1', previous => ({ ...previous, notesReviewed: true }));
  expect(demoActivityByDate(free).get(demoDay)?.total).toBe(baseline + 1);
});
