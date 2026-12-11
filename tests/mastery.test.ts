import { describe, expect, it, vi } from 'vitest';
import { masteryParams, parentSummary, stateFor, subjectSummary, topicMastery } from '../src/lib/mastery/engine';
import { objectiveMarks, partialSelectMarks, type LeafQuestion } from '../src/lib/assessment';
import { answer, now, scenarios } from './fixtures/mastery-scenarios';

vi.mock('server-only', () => ({}));

const run = (name: string) => {
  const scenario = scenarios.find(item => item.name === name)!;
  return topicMastery('topic', scenario.evidence, scenario.outstanding, scenario.engagement, now);
};

describe('mastery engine scenarios', () => {
  it('keeps new and only-studied topics unassessed, never 0%', () => {
    expect(run('New topic with no activity')).toMatchObject({ state: 'Unassessed', mastery: null, confidence: null, reviewStatus: 'Needs first assessment' });
    const studied = run('Notes reviewed and flashcards rated, no assessment');
    expect(studied).toMatchObject({ state: 'Unassessed', mastery: null, confidence: null });
    expect(studied.explanation).toMatch(/no assessment has measured understanding/);
    expect(studied.engagement.recall.easy).toBe(6);
  });

  it('treats one correct recall answer as a high estimate with limited evidence', () => {
    expect(run('One correct recall question')).toMatchObject({ state: 'Strong', mastery: 100, confidence: 'Limited evidence' });
  });

  it('gives strong evidence only for varied questions across separate assessments', () => {
    const result = run('Six varied correct questions across two assessments');
    expect(result).toMatchObject({ mastery: 100, confidence: 'Strong evidence', coverage: { questions: 6, assessments: 2 } });
    expect(result.coverage.skills).toHaveLength(6);
  });

  it('flags poor diagnostic performance with evidence-based revision points', () => {
    const result = run('Poor diagnostic performance');
    expect(result.state).toBe('Needs attention');
    expect(result.mastery).toBe(20);
    expect(result.confidence).toBe('Moderate evidence');
    expect(result.revision.map(item => item.prompt)).toEqual(['Explain why muscle cells contain many mitochondria.', 'Where does glycolysis take place?', 'Compare aerobic and anaerobic respiration.']);
  });

  it('lets newer attempts count more without erasing earlier evidence', () => {
    const result = run('Improved performance on a later assessment');
    // (1 × 3 + 0.6 × 1) / (1 × 3 + 0.6 × 3) = 3.6 / 4.8 = 75%
    expect(result).toMatchObject({ mastery: 75, state: 'Progressing', latest: { earned: 3, max: 3, percent: 100 } });
  });

  it('excludes pending written answers until marked, then includes them once', () => {
    const pending = run('Written answer pending marking');
    expect(pending).toMatchObject({ mastery: 100, coverage: { marks: 1 }, outstanding: { pending: 2 } });
    expect(pending.explanation).toMatch(/awaiting marking and not counted/);
    const marked = run('Same written answer after AI marking (1 of 2)');
    // AI marks weigh 0.85: (1.25 × 1 + 1.25 × 0.85 × 1) / (1.25 × 1 + 1.25 × 0.85 × 2) = 2.3125 / 3.375 ≈ 69%
    expect(marked).toMatchObject({ mastery: 69, coverage: { marks: 3, questions: 2 } });
  });

  it('does not inflate confidence when the same quiz is retaken', () => {
    const once = run('Identical quiz taken once');
    const thrice = run('Identical quiz retaken three times');
    expect(once.confidence).toBe('Moderate evidence');
    expect(thrice.confidence).toBe('Moderate evidence');
    expect(thrice.coverage).toMatchObject({ questions: 3, assessments: 1, attempts: 3 });
    expect(thrice.mastery!).toBeGreaterThan(once.mastery!);
  });

  it('never counts the same marked answer twice', () => {
    const item = answer({ attemptId: 'x', earned: 0, max: 2 });
    expect(topicMastery('topic', [item, { ...item }, { ...item }], undefined, undefined, now)).toMatchObject({ mastery: 0, coverage: { marks: 2, questions: 1 } });
  });

  it('applies recency, consistency and review rules deterministically', () => {
    const old = [1, 2, 3, 4, 5, 6].map(index => answer({ attemptId: index < 4 ? 'o1' : 'o2', assessmentId: index < 4 ? 'qa' : 'qb', submittedAt: '2026-08-01T10:00:00Z', earned: 1, max: 1,
      skill: ['recall', 'concept', 'application'][index % 3] }));
    expect(topicMastery('topic', old, undefined, undefined, now)).toMatchObject({ confidence: 'Moderate evidence', reviewStatus: 'Review due' });
    const swing = [...[1, 2, 3].map(index => answer({ attemptId: 's1', assessmentId: 'qa', submittedAt: '2026-12-10T10:00:00Z', earned: 0, max: 1, skill: ['recall', 'concept', 'application'][index - 1] })),
      ...[1, 2, 3].map(index => answer({ attemptId: 's2', assessmentId: 'qb', submittedAt: '2026-12-12T10:00:00Z', earned: 1, max: 1, skill: ['recall', 'concept', 'application'][index - 1] }))];
    expect(topicMastery('topic', swing, undefined, undefined, now).confidence).toBe('Moderate evidence');
    const fresh = topicMastery('topic', [answer({ attemptId: 'f', submittedAt: '2026-12-19T10:00:00Z', earned: 1, max: 2 })], undefined, undefined, now);
    expect(fresh).toMatchObject({ state: 'Developing', reviewStatus: 'Up to date', reviewDue: '2026-12-26T10:00:00.000Z' });
  });

  it('keeps estimates within range and maps thresholds to states', () => {
    for (const scenario of scenarios) {
      const result = topicMastery('topic', scenario.evidence, scenario.outstanding, scenario.engagement, now);
      if (result.mastery !== null) { expect(result.mastery).toBeGreaterThanOrEqual(0); expect(result.mastery).toBeLessThanOrEqual(100); }
    }
    expect([0, 39, 40, 59, 60, 79, 80, 100].map(stateFor)).toEqual(['Needs attention', 'Needs attention', 'Developing', 'Developing', 'Progressing', 'Progressing', 'Strong', 'Strong']);
    expect(masteryParams.version).toBe('mastery-v1');
  });

  it('aggregates parents and subjects only from assessed topics and reports missing coverage', () => {
    const assessed = run('Poor diagnostic performance');
    const empty = run('New topic with no activity');
    expect(parentSummary([assessed, empty, empty])).toMatchObject({ assessedChildren: 1, children: 3, mastery: null, note: '1 of 3 subtopics assessed · not enough for a combined estimate' });
    expect(parentSummary([assessed, run('One correct recall question')])).toMatchObject({ mastery: 60 });
    expect(subjectSummary([assessed, empty])).toEqual({ topics: 2, assessedTopics: 1, mastery: 20, label: '20% estimated mastery · 1 of 2 topics assessed' });
    expect(subjectSummary([empty])).toMatchObject({ mastery: null, label: 'Not assessed' });
  });
});

describe('multiple-select partial credit (policy partial-v1)', () => {
  const options = ['a', 'b', 'c', 'd'];
  it('matches the documented formula, rounding and bounds', () => {
    expect(partialSelectMarks(2, ['a', 'b'], options, ['a', 'b'])).toBe(2);
    expect(partialSelectMarks(2, ['a', 'b'], options, ['a'])).toBe(1);
    expect(partialSelectMarks(2, ['a', 'b'], options, ['a', 'c'])).toBe(0);
    expect(partialSelectMarks(2, ['a', 'b'], options, ['a', 'b', 'c'])).toBe(1);
    expect(partialSelectMarks(2, ['a', 'b'], options, options)).toBe(0);
    expect(partialSelectMarks(2, ['a', 'b'], options, ['c', 'd'])).toBe(0);
    expect(partialSelectMarks(2, ['a', 'b', 'c'], ['a', 'b', 'c', 'd', 'e'], ['a'])).toBe(0.67);
    expect(partialSelectMarks(2, [], options, ['a'])).toBe(0);
    expect(partialSelectMarks(2, ['a', 'b'], ['a', 'b'], ['a'])).toBe(1);
  });

  it('applies only to questions carrying the policy, so earlier questions stay all-or-nothing', () => {
    const base = { id: 'q', prompt: 'p', difficulty: 'Medium' as const, explanation: '', type: 'multiple-select' as const, marks: 2, options: options.map(id => ({ id, label: id })), correct: ['a', 'b'] };
    expect(objectiveMarks(base as LeafQuestion, ['a'])).toBe(0);
    expect(objectiveMarks({ ...base, partial: true } as LeafQuestion, ['a'])).toBe(1);
  });
});

describe('server mastery overview', () => {
  it('reads only submitted, marked evidence for the owner and keeps engagement separate', async () => {
    const owner = 'owner-a';
    const tables: Record<string, Record<string, unknown>[]> = {
      topics: [{ id: 't1', owner_id: owner, subject_id: 's1', title: 'Respiration', parent_id: null }, { id: 't2', owner_id: owner, subject_id: 's1', title: 'Cells', parent_id: null }],
      assessment_attempts: [{ id: 'att', owner_id: owner, subject_id: 's1', assessment_id: 'a1', submitted_at: '2026-12-11T10:00:00Z', mode: 'practice' }],
      assessment_answers: [
        { owner_id: owner, attempt_id: 'att', question_id: 'q1', part: 'main', topic_id: 't1', status: 'marked', marks: '1.00', max_marks: 1, marked_by: 'rule', marked_at: null, checked_at: '2026-12-11T10:00:00Z' },
        { owner_id: owner, attempt_id: 'att', question_id: 'q2', part: 'main', topic_id: 't1', status: 'pending', marks: null, max_marks: 2, marked_by: null, marked_at: null, checked_at: null },
        { owner_id: owner, attempt_id: 'att', question_id: 'q3', part: 'main', topic_id: 't1', status: 'unanswered', marks: null, max_marks: 3, marked_by: null, marked_at: null, checked_at: null },
      ],
      assessment_questions: [{ id: 'q1', owner_id: owner, difficulty: 'Easy', skill: 'recall', type: 'boolean', prompt: 'P1' }],
      resource_sessions: [{ owner_id: owner, topic_id: 't2', kind: 'notes', completed_at: '2026-12-10T10:00:00Z' }],
      card_reviews: [{ owner_id: owner, topic_id: 't2', rating: 'easy', reviewed_at: '2026-12-10T11:00:00Z' }],
    };
    const filters: string[] = [];
    const writes: string[] = [];
    const client = {
      from(table: string) {
        const conditions: [string, string, unknown][] = [];
        const rows = () => (tables[table] ?? []).filter(row => conditions.every(([op, column, value]) => !(column in row) || (op === 'in' ? (value as unknown[]).includes(row[column]) : op === 'not' ? row[column] !== null : row[column] === value)));
        const builder: Record<string, unknown> = {};
        builder.select = () => builder;
        for (const op of ['eq', 'in']) builder[op] = (column: string, value: unknown) => { conditions.push([op, column, value]); if (column === 'owner_id') filters.push(table); return builder; };
        builder.not = (column: string) => { conditions.push(['not', column, null]); return builder; };
        for (const write of ['insert', 'update', 'upsert', 'delete']) builder[write] = () => { writes.push(table); return builder; };
        builder.returns = async () => ({ data: rows(), error: null });
        return builder;
      },
      rpc: async (name: string) => { writes.push(name); return { data: null, error: null }; },
    };
    const { readMastery } = await import('../src/lib/mastery/server');
    const overview = (await readMastery(client as never, owner, new Date('2026-12-12T00:00:00Z')))!;
    expect(overview.topics.t1).toMatchObject({ state: 'Strong', mastery: 100, confidence: 'Limited evidence', outstanding: { pending: 2, unanswered: 3 } });
    expect(overview.topics.t2).toMatchObject({ state: 'Unassessed', mastery: null, engagement: { notesReviewed: 1, recall: { easy: 1 } } });
    expect(overview.subjects.s1).toMatchObject({ assessedTopics: 1, topics: 2, mastery: 100 });
    expect(writes).toEqual([]);
    expect(new Set(filters)).toEqual(new Set(['topics', 'assessment_attempts', 'resource_sessions', 'card_reviews', 'assessment_answers', 'assessment_questions']));
  });
});
