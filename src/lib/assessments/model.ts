import { z } from 'zod';
import { questionTypes, type LeafQuestion, type QuestionType, type QuizQuestion } from '@/lib/assessment';

export const assessmentKinds = ['quiz', 'diagnostic'] as const;
export type AssessmentKind = typeof assessmentKinds[number];
export const skills = ['recall', 'concept', 'application', 'calculation', 'comparison', 'process', 'interpretation', 'explanation'] as const;
export type Skill = typeof skills[number];
export const difficulties = ['Mixed', 'Easy', 'Medium', 'Hard'] as const;
const leafTypes = ['multiple-choice', 'multiple-select', 'boolean', 'blank', 'short', 'long', 'numeric'] as const;
export const allTypes = Object.keys(questionTypes) as QuestionType[];

export const assessmentLimits = {
  quiz: { min: 4, max: 10, default: 6 },
  diagnostic: { min: 4, max: 12, perTopic: 2, topics: 8 },
  batchSize: 6,
  batchTokens: 3600,
  sourceChunks: 24,
  topicChunks: 12,
  diagnosticTopicChunks: 4,
  sourceCharacters: 24_000,
  promptBytes: 48_000,
  responseCharacters: 6_000,
};

const text = (max: number) => z.string().trim().min(1).max(max);
const label = z.string().regex(/^s[1-9][0-9]?$/);
const topicLabel = z.string().regex(/^t[1-8]$/);

// Every field is required; fields that do not apply to a type are empty lists, empty strings or null, so every
// schema-valid response can be checked and converted without guessing.
const leafFields = {
  difficulty: z.enum(['Easy', 'Medium', 'Hard']),
  prompt: text(600),
  marks: z.number().int().min(1).max(10),
  options: z.array(text(200)).max(6),
  correct: z.array(z.number().int().min(0).max(5)).max(6),
  blanks: z.array(z.strictObject({ label: text(60), accepted: z.array(text(80)).min(1).max(5) })).max(4),
  value: z.number().nullable(),
  tolerance: z.number().min(0).nullable(),
  units: z.array(z.strictObject({ label: text(16), factor: z.number().positive() })).max(4),
  model_answer: z.string().trim().max(1500),
  rubric: z.array(z.strictObject({ point: text(240), marks: z.number().int().min(1).max(5) })).max(8),
  explanation: text(700),
};
const leafSchema = z.strictObject({ type: z.enum(leafTypes), ...leafFields });
const questionSchema = z.strictObject({
  topic: topicLabel, type: z.enum([...leafTypes, 'structured']), skill: z.enum(skills), sources: z.array(label).min(1).max(3),
  ...leafFields, parts: z.array(leafSchema).max(4),
});
export const assessmentModelSchema = z.strictObject({ questions: z.array(questionSchema).min(1).max(8) });
export type AssessmentOutput = z.infer<typeof assessmentModelSchema>;
type LeafOutput = z.infer<typeof leafSchema>;

export const generateAssessmentSchema = z.strictObject({
  kind: z.enum(assessmentKinds),
  topics: z.array(z.uuid()).min(1).max(assessmentLimits.diagnostic.topics),
  count: z.number().int().min(assessmentLimits.quiz.min).max(assessmentLimits.diagnostic.max),
  difficulty: z.enum(difficulties).default('Mixed'),
  formats: z.array(z.enum(allTypes as [QuestionType, ...QuestionType[]])).min(1).max(allTypes.length).default(allTypes),
  regenerate: z.boolean().default(false),
}).superRefine((value, context) => {
  if (new Set(value.topics).size !== value.topics.length) context.addIssue({ code: 'custom', message: 'Duplicate topics.' });
  // A practice quiz covers one topic, or up to 8 for a combined Free study session with at least one question each.
  if (value.kind === 'quiz' && (value.count > assessmentLimits.quiz.max || value.count < value.topics.length)) context.addIssue({ code: 'custom', message: 'Each topic needs a question.' });
  if (value.kind === 'diagnostic' && value.count < value.topics.length) context.addIssue({ code: 'custom', message: 'Each topic needs a question.' });
});
export type GenerateAssessment = z.infer<typeof generateAssessmentSchema>;
const response = z.union([z.string().max(assessmentLimits.responseCharacters), z.array(z.string().max(200)).max(6)]);
export const responsesSchema = z.record(z.uuid(), z.record(z.string().regex(/^(main|[a-d])$/), response)).refine(value => Object.keys(value).length <= 40);

export class AssessmentValidationError extends Error {
  constructor(readonly code: 'schema' | 'sources' | 'coverage' | 'incomplete', message: string) { super(message); }
}
const reject = (message: string, code: AssessmentValidationError['code'] = 'schema') => { throw new AssessmentValidationError(code, message); };

export type TopicContext = { label: string; id: string; title: string; sources: string[] };
export type BatchPlan = { topics: { label: string; count: number }[]; count: number };

// Spreads questions evenly over topics, then packs topics into batches of at most batchSize questions.
export function planBatches(topics: string[], count: number): BatchPlan[] {
  const counts = topics.map((label, index) => ({ label, count: Math.floor(count / topics.length) + (index < count % topics.length ? 1 : 0) })).filter(item => item.count > 0);
  const batches: BatchPlan[] = [];
  for (const item of counts) {
    let remaining = item.count;
    while (remaining > 0) {
      let batch = batches.at(-1);
      if (!batch || batch.count >= assessmentLimits.batchSize) { batch = { topics: [], count: 0 }; batches.push(batch); }
      const take = Math.min(remaining, assessmentLimits.batchSize - batch.count);
      batch.topics.push({ label: item.label, count: take });
      batch.count += take;
      remaining -= take;
    }
  }
  return batches;
}

const normal = (value: string) => value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// Questions that need a picture the student cannot see.
const visual = /\b(diagram|figure|image|graph|picture|photo|table)\s+(below|above|shown)\b|\b(shown|labelled)\s+(below|above|in the (diagram|figure|image))\b|\bfig\.?\s*\d/i;
const catchAll = /\b(all|none|both) of the above\b/i;

function hash(value: string) {
  let h = 2166136261;
  for (const char of value) { h ^= char.codePointAt(0)!; h = Math.imul(h, 16777619); }
  return h >>> 0;
}
// Deterministic shuffle so the correct option does not sit in the position the model tends to choose.
function shuffled<T>(items: T[], seed: string) {
  const result = [...items];
  let state = hash(seed) || 1;
  for (let i = result.length - 1; i > 0; i--) {
    state = Math.imul(state ^ (state >>> 15), 2246822507) >>> 0;
    const j = state % (i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
const optionId = (index: number) => String.fromCharCode(97 + index);
// Placeholder labels such as "gap1" or "blank 2" are shown as "Gap 1", "Gap 2".
export const blankLabel = (label: string, index: number) => !label.trim() || /^(gap|blank|answer)[\s_-]*\d*$/i.test(label.trim()) ? `Gap ${index + 1}` : label.trim();

type Converted = { content: Record<string, unknown>; key: Record<string, unknown>; marks: number };

function convertLeaf(item: LeafOutput, seed: string, allowed: Set<QuestionType>): Converted {
  if (!allowed.has(item.type)) reject('A question used a format that was not selected.');
  if (visual.test(item.prompt)) reject('A question depends on a diagram or image.');
  const explanation = item.explanation;
  if (item.type === 'multiple-choice' || item.type === 'multiple-select' || item.type === 'boolean') {
    const options = item.options.map(option => option.trim());
    if (new Set(options.map(normal)).size !== options.length) reject('A question repeats an option.');
    if (options.some(option => catchAll.test(option))) reject('A question uses an "of the above" option.');
    const correct = [...new Set(item.correct)];
    if (correct.some(index => index >= options.length)) reject('An answer key points at a missing option.');
    if (item.type === 'boolean') {
      if (options.length !== 2 || normal(options[0]) !== 'true' || normal(options[1]) !== 'false' || correct.length !== 1) reject('A true or false question is malformed.');
      if (item.marks !== 1) reject('A true or false question must be worth 1 mark.');
      return { content: { options: [{ id: 'true', label: 'True' }, { id: 'false', label: 'False' }] }, key: { type: item.type, marks: 1, correct: [correct[0] === 0 ? 'true' : 'false'], explanation }, marks: 1 };
    }
    if (item.type === 'multiple-choice' && (options.length < 3 || options.length > 5 || correct.length !== 1 || item.marks > 2)) reject('A multiple-choice question needs 3 to 5 options and one correct answer.');
    if (item.type === 'multiple-select' && (options.length < 4 || correct.length < 2 || correct.length >= options.length || item.marks > 3)) reject('A multiple-select question needs at least two correct and one incorrect option.');
    const order = shuffled(options.map((label, index) => ({ label, index })), seed);
    const ids = new Map(order.map((option, position) => [option.index, optionId(position)]));
    // Multiple select uses partial credit (policy partial-v1); the key lists the option IDs the marking formula needs.
    const partial = item.type === 'multiple-select' ? { policy: 'partial-v1', options: order.map((_, position) => optionId(position)) } : {};
    return {
      content: { options: order.map((option, position) => ({ id: optionId(position), label: option.label })), ...(item.type === 'multiple-select' ? { partial: true } : {}) },
      key: { type: item.type, marks: item.marks, correct: correct.map(index => ids.get(index)!).sort(), explanation, ...partial }, marks: item.marks,
    };
  }
  if (item.type === 'blank') {
    const gaps = item.prompt.match(/_{3,}/g)?.length ?? 0;
    if (!item.blanks.length || (gaps !== item.blanks.length && !(gaps === 0 && item.blanks.length === 1))) reject('A fill-in-the-blank question does not match its blanks.');
    if (item.marks > item.blanks.length * 2) reject('A fill-in-the-blank question has too many marks.');
    return {
      content: { blanks: item.blanks.map((blank, index) => ({ label: blankLabel(blank.label, index) })) },
      key: { type: 'blank', marks: item.marks, blanks: item.blanks.map(blank => ({ accepted: [...new Set(blank.accepted.map(value => value.trim()))], ignoreCase: true })), explanation }, marks: item.marks,
    };
  }
  if (item.type === 'numeric') {
    if (item.value === null || !Number.isFinite(item.value) || item.tolerance === null) reject('A numerical question has no answer.');
    const value = item.value!, tolerance = item.tolerance!;
    if (tolerance > Math.max(Math.abs(value) * 0.1, 0.5)) reject('A numerical tolerance is too wide.');
    if (item.marks > 4) reject('A numerical question has too many marks.');
    const units = item.units.map(unit => ({ label: unit.label.trim(), factor: unit.factor }));
    if (units.length && (units[0].factor !== 1 || new Set(units.map(unit => unit.label)).size !== units.length)) reject('A numerical question has inconsistent units.');
    return { content: { units: units.map(unit => ({ label: unit.label })) }, key: { type: 'numeric', marks: item.marks, value, tolerance, units, explanation }, marks: item.marks };
  }
  // Written answers: kept for later marking with their model answer and rubric; never scored automatically.
  if (!item.model_answer || !item.rubric.length) reject('A written question has no model answer or marking guidance.');
  const total = item.rubric.reduce((sum, point) => sum + point.marks, 0);
  if (total !== item.marks) reject('A written question’s rubric does not add up to its marks.');
  if (item.type === 'short' && item.marks > 4) reject('A short-answer question has too many marks.');
  if (item.type === 'long' && item.marks < 3) reject('A long-answer question needs at least 3 marks.');
  return {
    content: {}, key: { type: item.type, marks: item.marks, model: item.model_answer, rubric: item.rubric.map((point, index) => ({ id: String(index + 1), label: point.point, marks: point.marks })), explanation },
    marks: item.marks,
  };
}

const writtenTypes = new Set<QuestionType>(['short', 'long']);
// Written answers wait for later marking, so at most about a third of a batch may be written unless only written
// formats were selected. Validation allows one more than the requested limit before rejecting.
// Simple recall is limited to about a third of a batch (plus one before rejecting), so most questions test understanding.
export const recallLimit = (count: number) => Math.max(1, Math.floor(count / 3));
export function writtenLimit(count: number, allowed: QuestionType[]) {
  return allowed.some(type => !writtenTypes.has(type) && type !== 'structured') ? Math.max(1, Math.floor(count / 3)) : count;
}
function isWrittenQuestion(question: AssessmentOutput['questions'][number]) {
  if (question.type !== 'structured') return writtenTypes.has(question.type);
  const written = question.parts.filter(part => writtenTypes.has(part.type)).reduce((sum, part) => sum + part.marks, 0);
  return written * 2 > question.parts.reduce((sum, part) => sum + part.marks, 0);
}

export type DraftQuestion = { topic_id: string; type: QuestionType; difficulty: string; skill: Skill; prompt: string; marks: number; content: Record<string, unknown>; key: Record<string, unknown>; citations: { ordinal: number; chunk_id: string }[] };

// Validates one batch against its plan: topic labels, passages linked to the question's topic, answer-key consistency,
// marks, duplicates and formats. Returns questions ready to store.
export function convertBatch(output: AssessmentOutput, plan: BatchPlan, context: {
  topics: TopicContext[]; chunkIds: string[]; allowed: QuestionType[]; seen: Set<string>;
}): DraftQuestion[] {
  const allowed = new Set(context.allowed);
  const planned = new Map(plan.topics.map(topic => [topic.label, topic.count]));
  const questions = output.questions.slice(0, plan.count);
  if (questions.length < Math.max(1, plan.count - 1)) reject('Fewer questions were generated than requested.', 'incomplete');
  if (questions.filter(isWrittenQuestion).length > writtenLimit(plan.count, context.allowed) + 1) reject('Too many written-answer questions were generated.');
  if (questions.filter(question => question.skill === 'recall').length > recallLimit(plan.count) + 1) reject('Too many recall questions were generated.');
  const result = questions.map(question => {
    const topic = context.topics.find(item => item.label === question.topic);
    if (!topic || !planned.has(question.topic)) reject('A question was linked to a topic outside this assessment.', 'sources');
    const sources = [...new Set(question.sources)];
    if (sources.some(source => !topic!.sources.includes(source))) reject('Unknown source reference.', 'sources');
    const key = normal(question.prompt);
    if (context.seen.has(key)) reject('Duplicate questions were generated.');
    context.seen.add(key);
    let converted: Converted;
    if (question.type === 'structured') {
      if (!allowed.has('structured')) reject('A question used a format that was not selected.');
      if (question.parts.length < 2) reject('A structured question needs at least two parts.');
      if (visual.test(question.prompt)) reject('A question depends on a diagram or image.');
      const parts = question.parts.map((part, index) => ({ id: optionId(index), part, converted: convertLeaf(part, `${question.prompt}:${index}`, new Set([...allowed, ...leafTypes])) }));
      const marks = parts.reduce((sum, item) => sum + item.converted.marks, 0);
      converted = {
        marks,
        content: { parts: parts.map(({ id, part, converted }) => ({ id, type: part.type, prompt: part.prompt, marks: converted.marks, difficulty: part.difficulty, content: converted.content })) },
        key: { type: 'structured', marks, explanation: question.explanation, parts: parts.map(({ id, converted }) => ({ id, ...converted.key })) },
      };
    } else {
      converted = convertLeaf({ ...question, type: question.type }, question.prompt, allowed);
    }
    return {
      topic_id: topic!.id, type: question.type, difficulty: question.difficulty, skill: question.skill, prompt: question.prompt, marks: converted.marks,
      content: converted.content, key: converted.key,
      citations: sources.map((source, index) => ({ ordinal: index + 1, chunk_id: context.chunkIds[Number(source.slice(1)) - 1] })),
    };
  });
  // Every topic in the batch plan needs at least one question, so no topic is reported as assessed without evidence.
  // Each topic may fall at most one question short of its plan, so one topic cannot crowd out another.
  for (const [label, count] of planned) {
    const received = questions.filter(question => question.topic === label).length;
    if (!received) reject('A selected topic received no questions.', 'coverage');
    if (received < count - 1) reject('The questions were not spread across the selected topics.', 'coverage');
  }
  return result;
}

// --- Views shared by the server and the client ---------------------------------------------------------------

export type AnswerStatus = 'saved' | 'marked' | 'pending' | 'unanswered';
export type CriterionView = { id: string; awarded: number; max: number; evidence?: string };
export type FeedbackView = { explanation: string; correct: string[]; missing: string[]; misconceptions: string[]; improvement: string; sources: number[] };
export type AnswerView = {
  id: string; question: string; part: string; response: unknown; status: AnswerStatus; marks: number | null; maxMarks: number; checked: boolean;
  markedBy: 'rule' | 'ai' | null; criteria: CriterionView[] | null; feedback: FeedbackView | null; reviewRequired: boolean; markingFailure: string | null;
};
export type QuestionRow = { id: string; position: number; topic_id: string | null; topic_title: string; type: QuestionType; difficulty: 'Easy' | 'Medium' | 'Hard'; skill: Skill; prompt: string; marks: number; content: Record<string, unknown> };
export type SourceRef = { ordinal: number; title: string; location: string; removed: boolean; href?: string };
export type Summary = { earned: number; assessed: number; pending: number; unanswered: number; available: number; aiAssessed: number; review: number };
export type AttemptView = {
  assessment: { id: string; kind: AssessmentKind; title: string; createdAt: string };
  attempt: { id: string; mode: 'practice' | 'diagnostic'; startedAt: string; submittedAt: string | null; summary: Summary | null };
  questions: (QuestionRow & { sources: SourceRef[] })[];
  answers: AnswerView[];
  keys: Record<string, Record<string, unknown>>;
  topics: { id: string; title: string; hasNotes: boolean; hasCards: boolean }[];
};
export type AssessmentListItem = {
  id: string; kind: AssessmentKind; title: string; createdAt: string; questionCount: number; marks: number; topics: string[]; topicIds: string[];
  openAttempt: string | null; lastAttempt: { id: string; submittedAt: string; summary: Summary } | null; attempts: number;
};
export type AssessmentList = {
  assessments: AssessmentListItem[];
  topics: { id: string; title: string; sourceCount: number }[];
  allowance: { limit: number; used: number; availableAt: string | null } | null;
};

const partId = (question: string, part: string) => part === 'main' ? question : `${question}:${part}`;
export const partKey = (question: string, id: string) => id === question ? 'main' : id.slice(question.length + 1);

// Builds the shared QuizQuestion shape for the existing question components. Without a key the answer fields are
// inert placeholders that the interface never shows; written questions carry a single placeholder rubric for marks.
export function toQuizQuestion(row: QuestionRow, key?: Record<string, unknown>): QuizQuestion {
  const leaf = (id: string, type: QuestionType, prompt: string, marks: number, difficulty: QuestionRow['difficulty'], content: Record<string, unknown>, part?: Record<string, unknown>): LeafQuestion => {
    const base = { id, prompt, difficulty, explanation: String(part?.explanation ?? '') };
    if (type === 'short' || type === 'long') return { ...base, type, model: String(part?.model ?? ''), rubric: (part?.rubric as { id: string; label: string; marks: number }[]) ?? [{ id: 'total', label: '', marks }] };
    if (type === 'blank') {
      const accepted = (part?.blanks as { accepted: string[]; ignoreCase?: boolean }[] | undefined) ?? [];
      return { ...base, type, marks, blanks: ((content.blanks as { label: string }[]) ?? []).map((blank, index) => ({ label: blankLabel(blank.label, index), accepted: accepted[index]?.accepted ?? [], ignoreCase: accepted[index]?.ignoreCase })) };
    }
    if (type === 'numeric') {
      const units = (part?.units as { label: string; factor: number }[] | undefined) ?? ((content.units as { label: string }[] | undefined) ?? []).map(unit => ({ label: unit.label, factor: 1 }));
      return { ...base, type, marks, value: Number(part?.value ?? 0), tolerance: Number(part?.tolerance ?? 0), units: units.length ? units : undefined };
    }
    return { ...base, type: type as 'multiple-choice', marks, options: (content.options as { id: string; label: string }[]) ?? [], correct: (part?.correct as string[]) ?? [], partial: content.partial === true };
  };
  const common = { subjectId: '', topicId: row.topic_id ?? '' };
  if (row.type === 'structured') {
    const parts = (row.content.parts as { id: string; type: QuestionType; prompt: string; marks: number; difficulty: QuestionRow['difficulty']; content: Record<string, unknown> }[]) ?? [];
    const keyParts = (key?.parts as Record<string, unknown>[] | undefined) ?? [];
    return { ...common, id: row.id, prompt: row.prompt, difficulty: row.difficulty, explanation: String(key?.explanation ?? ''), type: 'structured',
      parts: parts.map(part => leaf(partId(row.id, part.id), part.type, part.prompt, part.marks, part.difficulty, part.content, keyParts.find(item => item.id === part.id))) };
  }
  return { ...common, ...leaf(row.id, row.type, row.prompt, row.marks, row.difficulty, row.content, key) } as QuizQuestion;
}

// Topic-level evidence from marked parts only. Pending and unanswered marks are reported, never counted as wrong.
export function topicBreakdown(view: Pick<AttemptView, 'questions' | 'answers'>) {
  const topics = new Map<string, { id: string | null; title: string; earned: number; assessed: number; pending: number; unanswered: number; available: number }>();
  for (const question of view.questions) {
    const key = question.topic_id ?? `removed:${question.topic_title}`;
    const entry = topics.get(key) ?? { id: question.topic_id, title: question.topic_title, earned: 0, assessed: 0, pending: 0, unanswered: 0, available: 0 };
    entry.available += question.marks;
    for (const answer of view.answers.filter(item => item.question === question.id)) {
      if (answer.status === 'marked') { entry.earned += answer.marks ?? 0; entry.assessed += answer.maxMarks; }
      else if (answer.status === 'pending') entry.pending += answer.maxMarks;
      else if (answer.status === 'unanswered') entry.unanswered += answer.maxMarks;
    }
    topics.set(key, entry);
  }
  return [...topics.values()].map(entry => ({
    ...entry,
    label: entry.assessed === 0 ? 'Not enough evidence' : entry.earned / entry.assessed >= 0.8 ? 'Secure in this attempt' : entry.earned / entry.assessed >= 0.5 ? 'Review' : 'Revise next',
  }));
}
