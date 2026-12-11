import { describe, expect, it } from 'vitest';
import { masteryTrend } from '../src/lib/mastery/trend';
import { subjectSummary, topicMastery } from '../src/lib/mastery/engine';
import { initialsFor } from '../src/lib/initials';
import { answer, now } from './fixtures/mastery-scenarios';

const topics = [{ id: 't1', subject_id: 's1' }, { id: 't2', subject_id: 's1' }, { id: 't3', subject_id: 's2' }];
const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();

describe('mastery trend (Profile graph)', () => {
  it('has no points without marked answers, so nothing is fabricated', () => {
    expect(masteryTrend(topics, [], now)).toEqual([]);
  });

  it('replays the unchanged engine: the latest point equals the current estimate', () => {
    const evidence = [answer({ attemptId: 'a1', topicId: 't1', earned: 3, max: 4, submittedAt: daysAgo(1) }), answer({ attemptId: 'a2', topicId: 't2', earned: 1, max: 4, submittedAt: daysAgo(15) })];
    const points = masteryTrend(topics, evidence, now);
    const current = subjectSummary(['t1', 't2'].map(id => topicMastery(id, evidence, undefined, undefined, now))).mastery;
    expect(points.at(-1)!.subjects.s1.mastery).toBe(current);
    // Weeks before an answer was submitted do not use it; the unassessed subject stays null, not 0.
    expect(points[0].subjects.s1).toMatchObject({ assessed: 1 });
    expect(points.at(-1)!.subjects.s1.assessed).toBe(2);
    expect(points.at(-1)!.subjects.s2).toEqual({ mastery: null, total: 0, assessed: 0 });
    // The chart starts at the first week with evidence.
    expect(points.length).toBe(3);
  });
});

describe('header avatar initials', () => {
  it('uses the student’s name, then email, never demo initials', () => {
    expect(initialsFor('Nur Aisyah binti Rahman', 'x@y.z')).toBe('NR');
    expect(initialsFor('maya', null)).toBe('M');
    expect(initialsFor('  ', 'ellis@example.com')).toBe('E');
    expect(initialsFor(null, null)).toBe('?');
  });
});
