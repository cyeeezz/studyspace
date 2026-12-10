export const questionTypes = {
  'multiple-choice': 'Multiple choice', 'multiple-select': 'Multiple select', boolean: 'True or false',
  blank: 'Fill in the blank', short: 'Short answer', long: 'Long answer', structured: 'Structured question', numeric: 'Numerical answer',
} as const;

export type QuestionType = keyof typeof questionTypes;
export type Difficulty = 'Easy' | 'Medium' | 'Hard';
export type QuizMode = 'Practice' | 'Exam' | 'Diagnostic';
type Base = { id: string; prompt: string; difficulty: Difficulty; explanation: string };
export type Option = { id: string; label: string };
export type RubricPoint = { id: string; label: string; marks: number };
export type WrittenQuestion = Base & { type: 'short' | 'long'; model: string; rubric: RubricPoint[] };
export type LeafQuestion = WrittenQuestion | (Base & { marks: number } & (
  | { type: 'multiple-choice' | 'multiple-select' | 'boolean'; options: Option[]; correct: string[] }
  | { type: 'blank'; blanks: { label: string; accepted: string[]; ignoreCase?: boolean }[] }
  | { type: 'numeric'; value: number; tolerance: number; units?: { label: string; factor: number }[] }
));
export type QuizQuestion = { subjectId: string; topicId: string; source?: string } & (LeafQuestion | (Base & { type: 'structured'; parts: LeafQuestion[] }));
export type Response = string | string[];
export type AssessmentFields = {
  responses?: Record<string, Response>;
  selfAssessment?: Record<string, string[]>;
  checkedQuestions?: Record<string, true>;
  mode?: QuizMode;
  questionIds?: string[];
  cursor?: string;
};

export function parts(question: QuizQuestion): LeafQuestion[] { return question.type === 'structured' ? question.parts : [question]; }
export function isWritten(question: LeafQuestion): question is WrittenQuestion { return question.type === 'short' || question.type === 'long'; }
export function maxMarks(question: QuizQuestion | LeafQuestion): number {
  if (question.type === 'structured') return question.parts.reduce((sum, part) => sum + maxMarks(part), 0);
  if (isWritten(question)) return question.rubric.reduce((sum, point) => sum + point.marks, 0);
  return question.marks;
}

export function numberValue(value: string): number | undefined {
  const text = value.trim().replaceAll('−', '-');
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text)) return undefined;
  const number = Number(text);
  return Number.isFinite(number) ? number : undefined;
}

export function hasAnswer(response?: Response) {
  return typeof response === 'string' ? Boolean(response.trim()) : Boolean(response?.some(value => value.trim()));
}

export function answersReady(question: LeafQuestion, response?: Response) {
  if (question.type === 'blank') return Array.isArray(response) && question.blanks.every((_, index) => Boolean(response[index]?.trim()));
  if (question.type === 'numeric') return Array.isArray(response) && numberValue(response[0] ?? '') !== undefined &&
    (!question.units || question.units.some(unit => unit.label === response[1]));
  return hasAnswer(response);
}

export function objectiveMarks(question: LeafQuestion, response?: Response): number {
  if (isWritten(question) || !answersReady(question, response)) return 0;
  if (question.type === 'numeric' && Array.isArray(response)) {
    const factor = question.units?.find(unit => unit.label === response[1])?.factor ?? 1;
    const converted = numberValue(response[0])! * factor;
    return Math.abs(converted - question.value) <= question.tolerance + Number.EPSILON * Math.abs(question.value) ? question.marks : 0;
  }
  if (question.type === 'blank' && Array.isArray(response)) {
    return question.blanks.every((blank, index) => blank.accepted.some(answer => {
      const value = response[index].trim();
      return blank.ignoreCase ? answer.toLowerCase() === value.toLowerCase() : answer === value;
    })) ? question.marks : 0;
  }
  if ('correct' in question) {
    const selections = new Set(Array.isArray(response) ? response : [response]);
    return selections.size === question.correct.length && question.correct.every(option => selections.has(option)) ? question.marks : 0;
  }
  return 0;
}

export function assess(question: QuizQuestion, attempt: AssessmentFields) {
  let automatic = 0, written = 0, pending = 0;
  let incorrect = false;
  for (const part of parts(question)) {
    const response = attempt.responses?.[part.id];
    if (isWritten(part)) {
      const points = attempt.selfAssessment?.[part.id];
      if (hasAnswer(response) && !points) pending += maxMarks(part);
      if (hasAnswer(response) && points) written += part.rubric.filter(point => points.includes(point.id)).reduce((sum, point) => sum + point.marks, 0);
    } else {
      const awarded = objectiveMarks(part, response);
      automatic += awarded;
      if (hasAnswer(response) && awarded < maxMarks(part)) incorrect = true;
    }
  }
  return { automatic, written, pending, maximum: maxMarks(question), incorrect };
}

export function summariseQuiz(questions: QuizQuestion[], attempt: AssessmentFields) {
  return questions.reduce((total, question) => {
    const score = assess(question, attempt);
    return { automatic: total.automatic + score.automatic, written: total.written + score.written, pending: total.pending + score.pending, maximum: total.maximum + score.maximum };
  }, { automatic: 0, written: 0, pending: 0, maximum: 0 });
}
