import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { objectiveMarks, parts, type LeafQuestion } from '../src/lib/assessment';
import {
  AssessmentValidationError, allTypes, assessmentModelSchema, convertBatch, generateAssessmentSchema, planBatches, responsesSchema, toQuizQuestion, topicBreakdown, writtenLimit, blankLabel,
  type AssessmentOutput, type BatchPlan, type QuestionRow,
} from '../src/lib/assessments/model';
import { QuestionFeedback, QuestionFields } from '../src/components/quiz-question';

const chunks = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', '33333333-3333-4333-8333-333333333333'];
const topicA = 'aaaaaaaa-0000-4000-8000-000000000001', topicB = 'aaaaaaaa-0000-4000-8000-000000000002';
const topics = [{ label: 't1', id: topicA, title: 'Cell structure', sources: ['s1', 's2'] }, { label: 't2', id: topicB, title: 'Respiration', sources: ['s3'] }];
const leafEmpty = { options: [], correct: [], blanks: [], value: null, tolerance: null, units: [], model_answer: '', rubric: [] };
const empty = { ...leafEmpty, parts: [] };
type Q = AssessmentOutput['questions'][number];
const q = (fields: Partial<Q>): Q => ({ ...empty, topic: 't1', type: 'multiple-choice', skill: 'concept', sources: ['s1'], difficulty: 'Medium', prompt: 'Which organelle assembles proteins?', marks: 1, explanation: 'Ribosomes assemble proteins.', ...fields } as Q);
const mc = q({ options: ['Ribosome', 'Nucleus', 'Vacuole', 'Cell wall'], correct: [0] });
const all = [
  mc,
  q({ type: 'multiple-select', prompt: 'Which statements about mitochondria are supported?', topic: 't2', sources: ['s3'], options: ['Release energy', 'Site of aerobic stages', 'Contain chlorophyll', 'Absent from muscle'], correct: [0, 1], marks: 2 }),
  q({ type: 'boolean', prompt: 'Every plant cell contains chloroplasts.', options: ['True', 'False'], correct: [1] }),
  q({ type: 'blank', prompt: 'Prokaryotic DNA is found in the ____.', blanks: [{ label: 'Region', accepted: ['nucleoid', 'nucleoid region'] }] }),
  q({ type: 'numeric', skill: 'calculation', topic: 't2', sources: ['s3'], prompt: 'A cell releases 2 J each second. How much energy is released in 10 s?', value: 20, tolerance: 0, units: [{ label: 'J', factor: 1 }, { label: 'kJ', factor: 1000 }], marks: 2 }),
  q({ type: 'short', skill: 'explanation', prompt: 'Explain why muscle cells contain many mitochondria.', model_answer: 'They need a continuous supply of ATP.', rubric: [{ point: 'Links mitochondria to ATP', marks: 1 }, { point: 'Links to high energy demand', marks: 1 }], marks: 2 }),
  q({ type: 'long', skill: 'comparison', prompt: 'Compare prokaryotic and eukaryotic cells.', model_answer: 'Prokaryotes lack a nucleus; eukaryotes have one.', rubric: [{ point: 'Nucleus difference', marks: 2 }, { point: 'Membrane-bound organelles', marks: 2 }], marks: 4 }),
  q({ type: 'structured', skill: 'application', topic: 't2', sources: ['s3'], prompt: 'A runner switches to anaerobic respiration.', marks: 1, parts: [
    { ...leafEmpty, type: 'numeric', difficulty: 'Easy', prompt: 'How many seconds are in 2 minutes?', value: 120, tolerance: 0, marks: 1, explanation: '2 × 60.' },
    { ...leafEmpty, type: 'short', difficulty: 'Medium', prompt: 'Name the product in muscle cells.', model_answer: 'Lactic acid.', rubric: [{ point: 'Lactic acid', marks: 1 }], marks: 1, explanation: 'Lactic acid fermentation.' },
  ] as Q['parts'] }),
];
const plan = (counts: Record<string, number>): BatchPlan => ({ topics: Object.entries(counts).map(([label, count]) => ({ label, count })), count: Object.values(counts).reduce((a, b) => a + b, 0) });
const convert = (questions: Q[], batch = plan({ t1: questions.filter(item => item.topic === 't1').length, t2: questions.filter(item => item.topic === 't2').length }), allowed = allTypes) =>
  convertBatch(assessmentModelSchema.parse({ questions }), { ...batch, topics: batch.topics.filter(topic => topic.count > 0) }, { topics, chunkIds: chunks, allowed, seen: new Set() });
const fails = (questions: Q[], code: string, message?: RegExp, batch?: BatchPlan, allowed?: typeof allTypes) => {
  try { convert(questions, batch, allowed); } catch (error) {
    expect(error).toBeInstanceOf(AssessmentValidationError);
    expect((error as AssessmentValidationError).code).toBe(code);
    if (message) expect((error as Error).message).toMatch(message);
    return;
  }
  throw new Error('Expected validation to fail');
};

describe('assessment generation validation', () => {
  it('converts every question format into public content, a protected key and citations', () => {
    const drafts = convert(all);
    expect(drafts.map(item => item.type)).toEqual(['multiple-choice', 'multiple-select', 'boolean', 'blank', 'numeric', 'short', 'long', 'structured']);
    for (const draft of drafts) {
      expect(JSON.stringify(draft.content)).not.toMatch(/correct|accepted|model|rubric|tolerance|explanation/);
      expect(draft.citations.length).toBeGreaterThan(0);
    }
    const choice = drafts[0];
    const options = choice.content.options as { id: string; label: string }[];
    expect(options.find(option => option.id === (choice.key.correct as string[])[0])?.label).toBe('Ribosome');
    expect(drafts[2].key).toMatchObject({ correct: ['false'], marks: 1 });
    expect(drafts[4].key).toMatchObject({ value: 20, tolerance: 0, units: [{ label: 'J', factor: 1 }, { label: 'kJ', factor: 1000 }] });
    expect(drafts[6].key).toMatchObject({ model: expect.any(String), rubric: [{ id: '1', marks: 2 }, { id: '2', marks: 2 }] });
    expect(drafts[7]).toMatchObject({ marks: 2, topic_id: topicB });
    expect(drafts[7].citations).toEqual([{ ordinal: 1, chunk_id: chunks[2] }]);
  });

  it('marks new multiple-select questions with the partial-credit policy and caps recall questions', () => {
    const [select] = convert([all[1]]);
    expect(select.content).toMatchObject({ partial: true });
    expect(select.key).toMatchObject({ policy: 'partial-v1', options: ['a', 'b', 'c', 'd'] });
    expect(convert([mc])[0].key).not.toHaveProperty('policy');
    const recall = (index: number) => q({ ...mc, skill: 'recall', prompt: `Recall question ${index}?` });
    fails([recall(1), recall(2), recall(3), recall(4), q({ ...mc, prompt: 'Concept?' }), q({ ...mc, prompt: 'Concept two?' })], 'schema', /recall/);
    expect(convert([recall(1), recall(2), recall(3), q({ ...mc, prompt: 'Concept?' }), q({ ...mc, prompt: 'Concept two?' }), q({ ...mc, prompt: 'Concept three?' })])).toHaveLength(6);
  });

  it('shuffles options deterministically so the answer is not always first', () => {
    const positions = Array.from({ length: 12 }, (_, index) => {
      const [draft] = convert([q({ prompt: `Question number ${index} about ribosomes?`, options: ['Right', 'Wrong one', 'Wrong two', 'Wrong three'], correct: [0] })]);
      return (draft.content.options as { id: string; label: string }[]).findIndex(option => option.label === 'Right');
    });
    expect(new Set(positions).size).toBeGreaterThan(1);
    expect(convert([mc])[0].content).toEqual(convert([mc])[0].content);
  });

  it('rejects inconsistent answer keys and marks', () => {
    fails([q({ options: ['A', 'B', 'C'], correct: [0, 1] })], 'schema', /one correct answer/);
    fails([q({ options: ['A', 'B', 'C'], correct: [4] })], 'schema', /missing option/);
    fails([q({ options: ['A', 'a', 'C'], correct: [0] })], 'schema', /repeats an option/);
    fails([q({ options: ['A', 'B', 'All of the above'], correct: [2] })], 'schema', /of the above/);
    fails([q({ type: 'multiple-select', options: ['A', 'B', 'C', 'D'], correct: [0, 1, 2, 3], marks: 2 })], 'schema', /incorrect option/);
    fails([q({ type: 'boolean', options: ['Yes', 'No'], correct: [0] })], 'schema', /true or false/);
    fails([q({ type: 'short', model_answer: 'Answer', rubric: [{ point: 'One', marks: 1 }], marks: 2 })], 'schema', /add up/);
    fails([q({ type: 'long', model_answer: '', rubric: [], marks: 4 })], 'schema', /model answer/);
    fails([q({ type: 'numeric', value: null, tolerance: 0 })], 'schema', /no answer/);
    fails([q({ type: 'numeric', value: 10, tolerance: 5 })], 'schema', /tolerance/);
    fails([q({ type: 'numeric', value: 10, tolerance: 0, units: [{ label: 'kJ', factor: 1000 }, { label: 'J', factor: 1 }] })], 'schema', /units/);
    fails([q({ type: 'blank', prompt: 'Two gaps ____ and ____.', blanks: [{ label: 'One', accepted: ['x'] }] })], 'schema', /blanks/);
    fails([q({ type: 'structured', parts: [] })], 'schema', /two parts/);
  });

  it('rejects ungrounded, duplicated, image-dependent, unselected and incomplete output', () => {
    fails([q({ ...mc, sources: ['s3'] })], 'sources');
    fails([q({ ...mc, sources: ['s9'] })], 'sources');
    fails([q({ ...mc, topic: 't2', sources: ['s3'] })], 'sources', undefined, plan({ t1: 1 }));
    fails([mc, q({ ...mc, prompt: 'which organelle assembles proteins' })], 'schema', /Duplicate/);
    fails([q({ ...mc, prompt: 'Using the diagram below, which organelle assembles proteins?' })], 'schema', /diagram/);
    fails([mc], 'schema', /not selected/, undefined, ['numeric']);
    fails([mc], 'incomplete', undefined, plan({ t1: 3 }));
    // Regression: the first live quiz had four written questions out of six, leaving most marks awaiting marking.
    const written = (index: number) => q({ type: 'short', prompt: `Explain written point ${index}.`, model_answer: 'Model.', rubric: [{ point: 'Point', marks: 2 }], marks: 2 });
    fails([mc, q({ ...mc, prompt: 'Second choice question?' }), written(1), written(2), written(3), written(4)], 'schema', /written-answer/);
    expect(convert([mc, q({ ...mc, prompt: 'Second choice question?' }), q({ ...mc, prompt: 'Third choice question?' }), written(1), written(2), written(3)])).toHaveLength(6);
    expect(convert([written(1), written(2)], undefined, ['short', 'long'])).toHaveLength(2);
    fails([mc, q({ ...mc, prompt: 'Which organelle holds DNA?', options: ['Nucleus', 'Ribosome', 'Vacuole'] })], 'coverage', undefined, plan({ t1: 1, t2: 1 }));
    expect(convert([mc, q({ ...mc, prompt: 'Another question?' })], plan({ t1: 1 }))).toHaveLength(1);
    // Regression: a diagnostic planned 2 per topic produced 3, 2 and 1; a topic two short of its plan is rejected.
    const t2 = (index: number) => q({ ...mc, topic: 't2', sources: ['s3'], prompt: `Respiration question ${index}?` });
    const t1 = (index: number) => q({ ...mc, prompt: `Cell question ${index}?` });
    fails([t1(1), t1(2), t1(3), t2(1)], 'coverage', /spread/, plan({ t1: 1, t2: 3 }));
    expect(convert([t1(1), t1(2), t2(1)], plan({ t1: 1, t2: 2 }))).toHaveLength(3);
  });

  it('replaces placeholder blank labels with readable ones, including in saved questions', () => {
    expect(blankLabel('gap1', 0)).toBe('Gap 1');
    expect(blankLabel(' Blank_2 ', 1)).toBe('Gap 2');
    expect(blankLabel('', 2)).toBe('Gap 3');
    expect(blankLabel('Base paired with adenine', 0)).toBe('Base paired with adenine');
    const [draft] = convert([q({ type: 'blank', prompt: 'A pairs with ____ and G with ____.', blanks: [{ label: 'gap1', accepted: ['T'] }, { label: 'gap2', accepted: ['C'] }], marks: 2 })]);
    expect(draft.content).toEqual({ blanks: [{ label: 'Gap 1' }, { label: 'Gap 2' }] });
    const saved = toQuizQuestion({ id: 'q', position: 0, topic_id: topicA, topic_title: 'DNA', type: 'blank', difficulty: 'Easy', skill: 'recall', prompt: 'x', marks: 2, content: { blanks: [{ label: 'gap1' }, { label: 'gap2' }] } });
    expect(saved.type === 'blank' && saved.blanks.map(blank => blank.label)).toEqual(['Gap 1', 'Gap 2']);
  });

  it('limits written questions to about a third unless only written formats are selected', () => {
    expect(writtenLimit(6, allTypes)).toBe(2);
    expect(writtenLimit(4, allTypes)).toBe(1);
    expect(writtenLimit(2, allTypes)).toBe(1);
    expect(writtenLimit(6, ['short', 'long'])).toBe(6);
    expect(writtenLimit(6, ['short', 'structured'])).toBe(6);
  });

  it('spreads diagnostic questions across topics in batches of at most six', () => {
    expect(planBatches(['t1'], 6)).toEqual([{ topics: [{ label: 't1', count: 6 }], count: 6 }]);
    expect(planBatches(['t1'], 10)).toEqual([{ topics: [{ label: 't1', count: 6 }], count: 6 }, { topics: [{ label: 't1', count: 4 }], count: 4 }]);
    const batches = planBatches(['t1', 't2', 't3', 't4', 't5'], 12);
    expect(batches.map(batch => batch.count)).toEqual([6, 6]);
    const totals = new Map<string, number>();
    for (const batch of batches) for (const topic of batch.topics) totals.set(topic.label, (totals.get(topic.label) ?? 0) + topic.count);
    expect([...totals.values()]).toEqual([3, 3, 2, 2, 2]);
  });

  it('validates generation settings and answer payloads', () => {
    expect(generateAssessmentSchema.safeParse({ kind: 'quiz', topics: [topicA], count: 6 }).success).toBe(true);
    // A combined quiz (Free study) may cover several topics, with at least one question each.
    expect(generateAssessmentSchema.safeParse({ kind: 'quiz', topics: [topicA, topicB], count: 6 }).success).toBe(true);
    expect(generateAssessmentSchema.safeParse({ kind: 'quiz', topics: [topicA, topicB], count: 1 }).success).toBe(false);
    expect(generateAssessmentSchema.safeParse({ kind: 'quiz', topics: [topicA], count: 11 }).success).toBe(false);
    expect(generateAssessmentSchema.safeParse({ kind: 'diagnostic', topics: [topicA, topicB], count: 12 }).success).toBe(true);
    expect(generateAssessmentSchema.safeParse({ kind: 'diagnostic', topics: [topicA, topicA], count: 4 }).success).toBe(false);
    expect(generateAssessmentSchema.safeParse({ kind: 'diagnostic', topics: [topicA], count: 13 }).success).toBe(false);
    expect(responsesSchema.safeParse({ [topicA]: { main: 'a', b: ['1', 'J'] } }).success).toBe(true);
    expect(responsesSchema.safeParse({ [topicA]: { e: 'a' } }).success).toBe(false);
    expect(responsesSchema.safeParse({ [topicA]: { main: 'x'.repeat(6001) } }).success).toBe(false);
  });
});

describe('assessment marking and results', () => {
  const rows: QuestionRow[] = convert(all).map((draft, position) => ({ id: `q${position}`, position, topic_id: draft.topic_id, topic_title: draft.topic_id === topicA ? 'Cell structure' : 'Respiration',
    type: draft.type, difficulty: draft.difficulty as QuestionRow['difficulty'], skill: draft.skill, prompt: draft.prompt, marks: draft.marks, content: draft.content }));
  const keys = convert(all).map(draft => draft.key);

  it('renders questions without answers before checking and marks objectively with the key afterwards', () => {
    const hidden = rows.map(row => toQuizQuestion(row));
    const html = renderToStaticMarkup(createElement(QuestionFields, { question: hidden[0], attempt: { responses: {} }, disabled: false, onChange: () => {} }));
    expect(html).toContain('Ribosome');
    expect(hidden.flatMap(parts).map(part => ('correct' in part ? part.correct.length : 0) + (part.type === 'blank' ? part.blanks.flatMap(blank => blank.accepted).length : 0))).toEqual(Array(9).fill(0));
    const shown = rows.map((row, index) => toQuizQuestion(row, keys[index]));
    const choice = shown[0] as LeafQuestion & { correct: string[] };
    expect(objectiveMarks(choice, choice.correct[0])).toBe(1);
    // Generated blanks ignore case and surrounding spaces, as the SQL marking does.
    expect(objectiveMarks(shown[3] as LeafQuestion, [' NUCLEOID REGION '])).toBe(1);
    expect(objectiveMarks(shown[3] as LeafQuestion, ['Nucleoid'])).toBe(1);
    expect(objectiveMarks(shown[3] as LeafQuestion, ['nucleus'])).toBe(0);
    expect(objectiveMarks(shown[4] as LeafQuestion, ['0.02', 'kJ'])).toBe(2);
    expect(objectiveMarks(shown[4] as LeafQuestion, ['20'])).toBe(0);
    expect(parts(shown[7]).map(part => part.id)).toEqual(['q7:a', 'q7:b']);
  });

  it('shows written answers as awaiting marking without self-assessment, and keeps demo self-assessment', () => {
    const written = toQuizQuestion(rows[5], keys[5]);
    const personal = renderToStaticMarkup(createElement(QuestionFeedback, { question: written, attempt: { responses: { q5: 'They need energy.' } }, marks: { q5: { status: 'pending', marks: null } } }));
    expect(personal).toContain('Awaiting marking');
    expect(personal).toContain('Marking guidance');
    expect(personal).not.toContain('Record self-assessed mark');
    const demo = renderToStaticMarkup(createElement(QuestionFeedback, { question: written, attempt: { responses: { q5: 'They need energy.' } }, onAssess: () => {} }));
    expect(demo).toContain('Record self-assessed mark');
    const choice = toQuizQuestion(rows[0], keys[0]);
    const marked = renderToStaticMarkup(createElement(QuestionFeedback, { question: choice, attempt: { responses: { q0: 'z' } }, marks: { q0: { status: 'marked', marks: 1 } } }));
    expect(marked).toContain('1/1 marks');
  });

  it('shows criterion-level AI marking feedback, and labels demo marking as simulated', () => {
    const written = toQuizQuestion(rows[5], keys[5]);
    const ai = renderToStaticMarkup(createElement(QuestionFeedback, { question: written, attempt: { responses: { q5: 'Mitochondria make ATP.' } }, marks: { q5: {
      status: 'marked', marks: 1, markedBy: 'ai', reviewRequired: true, criteria: [{ id: '1', awarded: 1, max: 1, evidence: 'make ATP' }, { id: '2', awarded: 0, max: 1 }],
      feedback: { explanation: 'Partly correct.', correct: ['Links mitochondria to ATP'], missing: ['High energy demand'], misconceptions: [], improvement: 'Explain the demand.' } } } }));
    for (const text of ['1/2 marks · AI-assisted marking', 'Flagged for review', 'What you did well', 'Missing or incorrect', 'How to improve', 'Marking criteria', 'Links mitochondria to ATP · 1/1', '“make ATP”', 'not an official mark scheme', 'Model answer']) expect(ai).toContain(text);
    const failed = renderToStaticMarkup(createElement(QuestionFeedback, { question: written, attempt: { responses: { q5: 'x' } }, marks: { q5: { status: 'pending', marks: null, markingFailure: 'truncated' } } }));
    expect(failed).toContain('Awaiting marking');
    expect(failed).toContain('can be marked again');
    const demo = renderToStaticMarkup(createElement(QuestionFeedback, { question: written, attempt: { responses: { q5: 'x' }, selfAssessment: { q5: ['1'] } }, onAssess: () => {} }));
    expect(demo).toContain('Simulated marking · demo only, no AI used');
    expect(demo).toContain('1/2 marks');
    expect(demo).not.toContain('AI-assisted marking');
  });

  it('reports topic evidence from marked answers only, never counting pending or unanswered marks as wrong', () => {
    const base = { id: 'answer', markedBy: null, criteria: null, feedback: null, reviewRequired: false, markingFailure: null };
    const answers = [
      { ...base, question: 'q0', part: 'main', response: 'a', status: 'marked' as const, marks: 1, maxMarks: 1, checked: true },
      { ...base, question: 'q5', part: 'main', response: 'x', status: 'pending' as const, marks: null, maxMarks: 2, checked: true },
      { ...base, question: 'q6', part: 'main', response: null, status: 'unanswered' as const, marks: null, maxMarks: 4, checked: true },
      { ...base, question: 'q1', part: 'main', response: ['a'], status: 'marked' as const, marks: 0, maxMarks: 2, checked: true },
    ];
    const breakdown = topicBreakdown({ questions: rows.slice(0, 7).map(row => ({ ...row, sources: [] })), answers });
    const cell = breakdown.find(topic => topic.id === topicA)!;
    expect(cell).toMatchObject({ earned: 1, assessed: 1, pending: 2, unanswered: 4, label: 'Secure in this attempt' });
    expect(breakdown.find(topic => topic.id === topicB)).toMatchObject({ earned: 0, assessed: 2, label: 'Revise next' });
    const unassessed = topicBreakdown({ questions: rows.slice(5, 7).map(row => ({ ...row, sources: [] })), answers: answers.slice(1, 3) });
    expect(unassessed[0].label).toBe('Not enough evidence');
  });
});
