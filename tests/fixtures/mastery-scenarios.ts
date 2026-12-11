import type { Engagement, Evidence, Outstanding } from '../../src/lib/mastery/engine';

// Deterministic educational scenarios for the mastery engine. Synthetic, not real student work.
export const now = new Date('2026-12-20T12:00:00Z');
let counter = 0;
export function answer(fields: Partial<Evidence> & Pick<Evidence, 'attemptId' | 'earned' | 'max'>): Evidence {
  counter++;
  return {
    topicId: 'topic', questionId: `q${counter}`, part: 'main', assessmentId: 'quiz-1', submittedAt: '2026-12-11T10:00:00Z', markedAt: '2026-12-11T10:00:00Z',
    markedBy: 'rule', difficulty: 'Medium', skill: 'concept', type: 'multiple-choice', prompt: `Question ${counter}`, mode: 'practice', ...fields,
  };
}
const engagement = (fields: Partial<Engagement>): Engagement => ({ notesReviewed: 0, flashcardSessions: 0, recall: { again: 0, hard: 0, good: 0, easy: 0 }, lastStudied: null, ...fields });

const varied = ['recall', 'concept', 'application', 'comparison', 'calculation', 'process'];
const sameQuiz = (attemptId: string, submittedAt: string, earned: number[]) => earned.map((value, index) => answer({ attemptId, submittedAt, earned: value, max: 1, questionId: `same-${index}`, assessmentId: 'quiz-same' }));

export type Scenario = { name: string; evidence: Evidence[]; outstanding?: Outstanding; engagement?: Engagement };
export const scenarios: Scenario[] = [
  { name: 'New topic with no activity', evidence: [] },
  { name: 'Notes reviewed and flashcards rated, no assessment', evidence: [], engagement: engagement({ notesReviewed: 1, flashcardSessions: 2, recall: { again: 0, hard: 1, good: 5, easy: 6 }, lastStudied: '2026-12-11T09:00:00Z' }) },
  { name: 'One correct recall question', evidence: [answer({ attemptId: 'a1', earned: 1, max: 1, skill: 'recall', difficulty: 'Easy' })] },
  { name: 'Six varied correct questions across two assessments', evidence: varied.map((skill, index) => answer({
    attemptId: index < 3 ? 'a1' : 'a2', assessmentId: index < 3 ? 'quiz-1' : 'diag-1', submittedAt: index < 3 ? '2026-12-10T10:00:00Z' : '2026-12-12T10:00:00Z', earned: 2, max: 2, skill,
    difficulty: index % 3 === 0 ? 'Easy' : index % 3 === 1 ? 'Medium' : 'Hard' })) },
  { name: 'Poor diagnostic performance', evidence: [
    answer({ attemptId: 'd1', assessmentId: 'diag-1', mode: 'diagnostic', earned: 0, max: 2, prompt: 'Explain why muscle cells contain many mitochondria.' }),
    answer({ attemptId: 'd1', assessmentId: 'diag-1', mode: 'diagnostic', earned: 1, max: 2, prompt: 'Compare aerobic and anaerobic respiration.' }),
    answer({ attemptId: 'd1', assessmentId: 'diag-1', mode: 'diagnostic', earned: 0, max: 1, prompt: 'Where does glycolysis take place?' }),
  ] },
  { name: 'Improved performance on a later assessment', evidence: [
    ...[0, 0, 1].map(earned => answer({ attemptId: 'early', assessmentId: 'diag-1', submittedAt: '2026-12-05T10:00:00Z', earned, max: 1 })),
    ...[1, 1, 1].map(earned => answer({ attemptId: 'later', assessmentId: 'quiz-2', submittedAt: '2026-12-15T10:00:00Z', earned, max: 1 })),
  ] },
  { name: 'Written answer pending marking', evidence: [answer({ attemptId: 'w1', earned: 1, max: 1 })], outstanding: { pending: 2, unanswered: 0 } },
  { name: 'Same written answer after AI marking (1 of 2)', evidence: [answer({ attemptId: 'w1', earned: 1, max: 1 }), answer({ attemptId: 'w1', earned: 1, max: 2, markedBy: 'ai', type: 'short', skill: 'explanation' })] },
  { name: 'Identical quiz taken once', evidence: sameQuiz('r1', '2026-12-10T10:00:00Z', [1, 1, 0]) },
  { name: 'Identical quiz retaken three times', evidence: [...sameQuiz('r1', '2026-12-10T10:00:00Z', [1, 1, 0]), ...sameQuiz('r2', '2026-12-11T10:00:00Z', [1, 1, 1]), ...sameQuiz('r3', '2026-12-12T10:00:00Z', [1, 1, 1])] },
];
