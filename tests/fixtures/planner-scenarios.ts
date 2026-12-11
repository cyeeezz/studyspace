import type { PlanInput, PlanTopic } from '../../src/lib/planner/engine';

// Synthetic planner inputs (no personal data). Today is Monday 14 December 2026.
export const TODAY = '2026-12-14';
const blank = { again: 0, hard: 0, good: 0, easy: 0 };
let order = 0;
export function topic(id: string, subjectId: string, values: Partial<PlanTopic> = {}): PlanTopic {
  return {
    id, subjectId, title: values.title ?? id, order: order++, state: 'Unassessed', mastery: null, confidence: null, reviewDue: null, pending: 0,
    recall: blank, resources: { notes: true, flashcards: true, quizzes: 1, sources: 3 }, notesReviewedAt: null, ...values,
  };
}
export const weekdays = (minutes: number, weekend = 0) => [minutes, minutes, minutes, minutes, minutes, weekend, weekend];
export function input(values: Partial<PlanInput>): PlanInput {
  return { today: TODAY, subjects: [], topics: [], edges: [], availability: { weekday_minutes: weekdays(60), weekly_limit: 300, session_minutes: 25 }, fixed: [], ...values };
}

export const scenarios: { name: string; input: PlanInput; then?: { label: string; input: PlanInput } }[] = [
  {
    name: 'New student, no diagnostic',
    input: input({ subjects: [{ id: 'bio', name: 'Biology', examDate: null }], topics: [topic('cells', 'bio', { title: 'Cells' }), topic('respiration', 'bio', { title: 'Respiration' }), topic('dna', 'bio', { title: 'DNA' })] }),
  },
  {
    name: 'Several subjects, different exam dates',
    input: input({
      subjects: [{ id: 'bio', name: 'Biology', examDate: '2026-12-17' }, { id: 'maths', name: 'Maths', examDate: '2027-01-20' }, { id: 'history', name: 'History', examDate: null }],
      topics: [topic('cells', 'bio', { title: 'Cells', state: 'Developing', mastery: 55, confidence: 'Moderate evidence' }), topic('genes', 'bio', { title: 'Genes', state: 'Progressing', mastery: 70, confidence: 'Moderate evidence' }),
        topic('algebra', 'maths', { title: 'Algebra', state: 'Needs attention', mastery: 30, confidence: 'Moderate evidence' }), topic('calculus', 'maths', { title: 'Calculus' }),
        topic('tudors', 'history', { title: 'Tudors' })],
    }),
  },
  {
    name: 'Limited daily availability (20 min on two days, weekly cap 40)',
    input: input({ availability: { weekday_minutes: [20, 0, 20, 0, 0, 0, 0], weekly_limit: 40, session_minutes: 25 }, subjects: [{ id: 'bio', name: 'Biology', examDate: '2026-12-18' }],
      topics: [topic('cells', 'bio', { title: 'Cells', state: 'Needs attention', mastery: 25, confidence: 'Moderate evidence' }), topic('genes', 'bio', { title: 'Genes' }), topic('dna', 'bio', { title: 'DNA' })] }),
  },
  {
    name: 'Weak prerequisite',
    input: input({ subjects: [{ id: 'bio', name: 'Biology', examDate: '2026-12-21' }],
      topics: [topic('cells', 'bio', { title: 'Cell structure', state: 'Developing', mastery: 45, confidence: 'Moderate evidence' }), topic('resp', 'bio', { title: 'Respiration', state: 'Needs attention', mastery: 15, confidence: 'Moderate evidence' })],
      edges: [{ source: 'cells', target: 'resp' }] }),
  },
  {
    name: 'High mastery, limited evidence',
    input: input({ subjects: [{ id: 'bio', name: 'Biology', examDate: null }],
      topics: [topic('dna', 'bio', { title: 'DNA', state: 'Strong', mastery: 100, confidence: 'Limited evidence', reviewDue: '2027-01-10' }), topic('genes', 'bio', { title: 'Genes', state: 'Strong', mastery: 92, confidence: 'Strong evidence', reviewDue: '2027-01-12' })] }),
  },
  {
    name: 'Missed study day',
    input: input({ subjects: [{ id: 'bio', name: 'Biology', examDate: '2026-12-18' }], topics: [topic('cells', 'bio', { title: 'Cells' }), topic('genes', 'bio', { title: 'Genes' })],
      fixed: [{ id: 'm1', subjectId: 'bio', topicId: 'cells', date: '2026-12-11', minutes: 25, status: 'missed', pinned: false }] }),
  },
  {
    name: 'Assessment performance improves',
    input: input({ subjects: [{ id: 'bio', name: 'Biology', examDate: '2026-12-24' }], topics: [topic('cells', 'bio', { title: 'Cells', state: 'Needs attention', mastery: 20, confidence: 'Moderate evidence' }), topic('genes', 'bio', { title: 'Genes', state: 'Progressing', mastery: 65, confidence: 'Moderate evidence' })] }),
    then: { label: 'after a strong quiz on Cells', input: input({ subjects: [{ id: 'bio', name: 'Biology', examDate: '2026-12-24' }], topics: [topic('cells', 'bio', { title: 'Cells', state: 'Strong', mastery: 85, confidence: 'Moderate evidence', reviewDue: '2027-01-13' }), topic('genes', 'bio', { title: 'Genes', state: 'Progressing', mastery: 65, confidence: 'Moderate evidence' })] }) },
  },
  {
    name: 'Available study time changes',
    input: input({ subjects: [{ id: 'bio', name: 'Biology', examDate: '2026-12-22' }], topics: ['a', 'b', 'c', 'd'].map(id => topic(id, 'bio', { title: `Topic ${id.toUpperCase()}` })) }),
    then: { label: 'after cutting the routine to 25 minutes on Mon/Wed', input: input({ availability: { weekday_minutes: [25, 0, 25, 0, 0, 0, 0], weekly_limit: 50, session_minutes: 25 }, subjects: [{ id: 'bio', name: 'Biology', examDate: '2026-12-22' }], topics: ['a', 'b', 'c', 'd'].map(id => topic(id, 'bio', { title: `Topic ${id.toUpperCase()}` })) }) },
  },
];
