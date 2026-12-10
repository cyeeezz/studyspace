import { assess, hasAnswer, isWritten, maxMarks, parts, type AssessmentFields, type QuizQuestion } from './assessment';

export function chooseDiagnosticQuestions(bank: QuizQuestion[], subjectId: string, topicIds: string[]) {
  const candidates = bank.filter(question => question.subjectId === subjectId && topicIds.includes(question.topicId));
  const firstPass = topicIds.flatMap(id => candidates.find(question => question.topicId === id && !parts(question).some(isWritten)) ?? []);
  const extras = candidates.filter(item => !firstPass.includes(item) && item.type !== 'multiple-choice');
  const differentFormats = extras.filter((item, index) => extras.findIndex(other => other.type === item.type) === index);
  return [...firstPass, ...differentFormats.slice(0, 3)];
}

export function diagnosticEvidence(questions: QuizQuestion[], attempt: AssessmentFields) {
  let assessed = 0;
  let earned = 0;
  let pending = 0;
  for (const question of questions) {
    const marks = assess(question, attempt);
    earned += marks.automatic + marks.written;
    pending += marks.pending;
    assessed += parts(question).reduce((sum, part) => {
      if (!hasAnswer(attempt.responses?.[part.id]) || (isWritten(part) && !attempt.selfAssessment?.[part.id])) return sum;
      return sum + maxMarks(part);
    }, 0);
  }
  return { assessed, earned, pending, available: questions.reduce((total, question) => total + maxMarks(question), 0) };
}
