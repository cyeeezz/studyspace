import { describe, expect, it, vi } from 'vitest';
import { topicMastery } from '../src/lib/mastery/engine';
import { buildPlan } from '../src/lib/planner/engine';
import { planReadiness } from '../src/lib/planner/view';
import { answer, now } from './fixtures/mastery-scenarios';
import { input, topic, TODAY } from './fixtures/planner-scenarios';

vi.mock('server-only', () => ({}));

describe('diagnostic setup', () => {
  it('offers lengths that fit the generation limits and give every included topic a question', async () => {
    const { diagnosticLengths } = await import('../src/components/personal/assessments');
    expect(diagnosticLengths(3)).toEqual([{ label: 'Short', count: 4 }, { label: 'Standard', count: 6 }, { label: 'Longer', count: 12 }]);
    expect(diagnosticLengths(8)).toEqual([{ label: 'Short', count: 8 }, { label: 'Standard', count: 12 }]);
    for (const topics of [1, 2, 5, 8]) for (const length of diagnosticLengths(topics)) {
      expect(length.count).toBeGreaterThanOrEqual(topics);
      expect(length.count).toBeLessThanOrEqual(12);
      expect(length.count).toBeGreaterThanOrEqual(4);
    }
  });
});

describe('empty plans explain what is missing', () => {
  it('names the first missing requirement and an action', () => {
    expect(planReadiness({ subjects: 0, topics: 0, studyable: 0, minutes: 0 })?.label).toBe('Add a subject');
    expect(planReadiness({ subjects: 1, topics: 0, studyable: 0, minutes: 0 })?.label).toBe('Set your study routine');
    expect(planReadiness({ subjects: 1, topics: 0, studyable: 0, minutes: 300 }, 's1')).toMatchObject({ label: 'Add learning material', href: '/account/subjects?subject=s1&tab=materials' });
    expect(planReadiness({ subjects: 1, topics: 3, studyable: 0, minutes: 300 })?.text).toMatch(/need learning material/);
    expect(planReadiness({ subjects: 1, topics: 3, studyable: 2, minutes: 300 })).toBeNull();
  });

  it('gives a new student with material but no diagnostic an introductory plan', () => {
    const plan = buildPlan(input({ subjects: [{ id: 'bio', name: 'Biology', examDate: null }], topics: [topic('a', 'bio'), topic('b', 'bio')] }));
    expect(plan.sessions.length).toBeGreaterThan(0);
    expect(plan.sessions.every(session => session.activities.includes('quiz'))).toBe(true);
  });

  it('plans nothing for manual topics without any material, and says why', () => {
    const plan = buildPlan(input({ subjects: [{ id: 'bio', name: 'Biology', examDate: null }], topics: [topic('a', 'bio', { resources: { notes: false, flashcards: false, quizzes: 0, sources: 0 } })] }));
    expect(plan.sessions).toEqual([]);
    expect(plan.warnings.join(' ')).toMatch(/no learning material/);
  });
});

describe('diagnostic evidence flows into mastery and the plan', () => {
  it('counts marked diagnostic answers for their topic, ignores pending ones, and changes the plan', () => {
    const evidence = [
      answer({ attemptId: 'd1', mode: 'diagnostic', earned: 0, max: 2, topicId: 'a' }),
      answer({ attemptId: 'd1', mode: 'diagnostic', earned: 1, max: 2, topicId: 'a' }),
      answer({ attemptId: 'd1', mode: 'diagnostic', earned: 1, max: 1, topicId: 'a', difficulty: 'Easy' }),
    ];
    const mastery = topicMastery('a', evidence, { pending: 2, unanswered: 0 }, undefined, now);
    expect(mastery.mastery).not.toBeNull();
    expect(mastery.state).toBe('Needs attention');
    expect(mastery.coverage.attempts).toBe(1);
    // Pending written answers are excluded from the estimate, not counted as wrong.
    expect(topicMastery('a', evidence.slice(0, 2), { pending: 2, unanswered: 0 }, undefined, now).mastery).toBe(25);

    const before = buildPlan(input({ subjects: [{ id: 'bio', name: 'Biology', examDate: null }], topics: [topic('a', 'bio'), topic('b', 'bio')] }));
    const after = buildPlan(input({ subjects: [{ id: 'bio', name: 'Biology', examDate: null }],
      topics: [topic('a', 'bio', { state: mastery.state, mastery: mastery.mastery, confidence: mastery.confidence, pending: 2 }), topic('b', 'bio')],
      fixed: [{ id: 'kept', subjectId: 'bio', topicId: 'b', date: TODAY, minutes: 25, status: 'in_progress', pinned: false }] }));
    expect(before.sessions.find(session => session.topicId === 'a')?.activities).toEqual(['notes', 'quiz']);
    const revised = after.sessions.find(session => session.topicId === 'a')!;
    expect(revised.activities).toEqual(['notes', 'flashcards']);
    expect(revised.reason).toMatch(/needs more work/);
    expect(revised.detail).toMatch(/waiting for marking/);
    // The in-progress session for b is kept; no second session for b is added.
    expect(after.sessions.some(session => session.topicId === 'b')).toBe(false);
  });
});
