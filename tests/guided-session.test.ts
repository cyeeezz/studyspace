import { describe, expect, it } from 'vitest';
import { chooseGuidedSession, sessionComplete, sessionProgress } from '../src/lib/study/guided-session';

const order = ['t1', 't2', 't3'];
const rows = (sessions: { topic_id: string; kind: 'notes' | 'flashcards'; started_at: string; completed_at: string | null }[], attempts: { assessment_id: string; started_at: string; submitted_at: string | null }[] = [], quizLinks = [{ topic_id: 't1', assessment_id: 'q1' }]) =>
  sessionProgress({ sessions, attempts, quizLinks });
const done = (topic: string) => [
  { topic_id: topic, kind: 'notes' as const, started_at: '2026-12-01T00:00:00Z', completed_at: '2026-12-01T00:10:00Z' },
  { topic_id: topic, kind: 'flashcards' as const, started_at: '2026-12-01T00:20:00Z', completed_at: '2026-12-01T00:30:00Z' },
];

describe('interim Guided Study selection', () => {
  it('opens the first topic for a student with no study records or diagnostics', () => {
    expect(chooseGuidedSession(order, {})).toEqual({ topicId: 't1', reason: 'next' });
  });

  it('resumes the most recently active unfinished session, even later in topic order', () => {
    const progress = rows([
      { topic_id: 't2', kind: 'notes', started_at: '2026-12-02T00:00:00Z', completed_at: '2026-12-02T00:05:00Z' },
      { topic_id: 't3', kind: 'flashcards', started_at: '2026-12-05T00:00:00Z', completed_at: null },
    ]);
    expect(chooseGuidedSession(order, progress)).toEqual({ topicId: 't3', reason: 'resume' });
  });

  it('counts a topic complete only when notes, flashcards and a submitted linked quiz are all done', () => {
    expect(sessionComplete(rows(done('t1'))['t1'])).toBe(false);
    const open = rows(done('t1'), [{ assessment_id: 'q1', started_at: '2026-12-01T01:00:00Z', submitted_at: null }]);
    expect(open['t1'].started.quiz).toBe(true);
    expect(chooseGuidedSession(order, open)).toEqual({ topicId: 't1', reason: 'resume' });
    const finished = rows(done('t1'), [{ assessment_id: 'q1', started_at: '2026-12-01T01:00:00Z', submitted_at: '2026-12-01T01:10:00Z' }]);
    expect(sessionComplete(finished['t1'])).toBe(true);
    expect(chooseGuidedSession(order, finished)).toEqual({ topicId: 't2', reason: 'next' });
  });

  it('selects nothing when every session is complete, and reports an empty subject', () => {
    const all = rows([...done('t1'), ...done('t2')], [{ assessment_id: 'q1', started_at: 'x', submitted_at: '2026-12-01T01:10:00Z' }, { assessment_id: 'q2', started_at: 'x', submitted_at: '2026-12-01T01:10:00Z' }],
      [{ topic_id: 't1', assessment_id: 'q1' }, { topic_id: 't2', assessment_id: 'q2' }]);
    expect(chooseGuidedSession(['t1', 't2'], all)).toEqual({ topicId: null, reason: 'complete' });
    expect(chooseGuidedSession([], {})).toEqual({ topicId: null, reason: 'empty' });
  });

  it('ignores attempts on quizzes not linked to the topic', () => {
    const progress = rows([], [{ assessment_id: 'other', started_at: '2026-12-01T00:00:00Z', submitted_at: '2026-12-01T00:10:00Z' }]);
    expect(progress).toEqual({});
  });
});
