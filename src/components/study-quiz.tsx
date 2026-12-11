'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState, type FormEvent } from 'react';
import { Check, ChevronLeft, ChevronRight, SlidersHorizontal } from 'lucide-react';
import { answersReady, assess, maxMarks, parts, questionTypes, summariseQuiz, type Difficulty, type QuestionType, type QuizMode, type QuizQuestion } from '@/lib/assessment';
import { diagnosticEvidence } from '@/lib/diagnostic';
import { initial, type Demo } from '@/lib/demo';
import { seedGraph } from '@/lib/graph';
import { applyProgress, blankAttempt, type Attempt, type SessionProgress } from '@/lib/learning';
import { attemptQuestions, demoQuestionBank as bank, withLegacyResponses } from '@/lib/quiz-bank';
import { learningResource, type LearningResource } from '@/lib/resources';
import { QuestionFeedback, QuestionFields } from './quiz-question';
import { useDemo } from './provider';
import { Dialog, Progress, State } from './ui';

const initialTopics = initial.subjects.flatMap(subject => seedGraph(subject).topics.map(topic => ({ subjectId: subject.id, ...topic })));
const types = Object.keys(questionTypes) as QuestionType[];

type Save = (change: (progress: SessionProgress) => SessionProgress) => void;

export function StudyQuiz({ resource, progress, save, guidedPreset, diagnosticTopics }: {
  resource: LearningResource; progress: SessionProgress; save: Save; guidedPreset?: 'mixed' | 'standard'; diagnosticTopics?: { id: string; title: string }[];
}) {
  const router = useRouter();
  const { state, update } = useDemo();
  const { subjectId, topicId } = resource;
  const raw = progress.attempts.find(attempt => attempt.id === progress.activeQuizAttempt) ?? progress.attempts.at(-1) ?? blankAttempt;
  const preset = guidedPreset === 'mixed' && !raw.questionIds && !Object.keys(raw.answers).length && !raw.responses && !raw.submitted
    ? bank.filter(question => question.subjectId === subjectId && question.topicId === topicId).slice(0, 3).map(question => question.id) : undefined;
  const attempt = withLegacyResponses(preset?.length ? { ...raw, questionIds: preset } : raw);
  const questions = attemptQuestions(attempt, resource);
  const [configuring, setConfiguring] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [incorrectOnly, setIncorrectOnly] = useState(false);
  const mode = attempt.mode ?? 'Practice';
  const answered = (question: QuizQuestion) => parts(question).every(part => answersReady(part, attempt.responses?.[part.id]));
  const index = Math.max(0, questions.findIndex(question => question.id === (attempt.cursor ?? questions.find(item => !attempt.checkedQuestions?.[item.id])?.id)));
  const question = questions[index];
  const checked = question && Boolean(attempt.checkedQuestions?.[question.id]);
  const diagnostic = mode === 'Diagnostic';
  const deferred = mode === 'Exam' || diagnostic;
  const readyToSubmit = deferred || questions.every(question => attempt.checkedQuestions?.[question.id]);

  function change(changeAttempt: (current: Attempt) => Attempt, afterSubmission = false) {
    save(previous => {
      const active = previous.activeQuizAttempt ?? previous.attempts.at(-1)?.id;
      if (active !== attempt.id) return previous;
      const current = previous.attempts.find(item => item.id === active);
      if (!current || (current.submitted && !afterSubmission)) return previous;
      const resolved = withLegacyResponses(preset?.length && !current.questionIds ? { ...current, questionIds: preset } : current);
      const next = changeAttempt(resolved);
      return next === resolved ? previous : {
        ...previous, started: { ...previous.started, Quiz: true }, attempts: previous.attempts.map(item => item.id === next.id ? next : item),
      };
    });
  }

  function newAttempt(questionIds?: string[], nextMode: QuizMode = mode, destination?: { subjectId: string; topicId: string }) {
    function append(previous: SessionProgress): SessionProgress {
      const first = previous.attempts[0];
      const pristine = previous.attempts.length === 1 && !first.submitted && !Object.keys(first.answers).length && !Object.keys(first.responses ?? {}).length;
      const id = pristine ? first.id : Math.max(0, ...previous.attempts.map(item => item.id)) + 1;
      const next: Attempt = { id, answers: {}, responses: {}, submitted: false, questionIds, mode: nextMode };
      return { ...previous, activeQuizAttempt: id, started: { ...previous.started, Quiz: true }, attempts: pristine ? [next] : [...previous.attempts, next] };
    }
    if (destination && (destination.subjectId !== subjectId || destination.topicId !== topicId)) {
      update(data => applyProgress(data, `free:${destination.subjectId}:${destination.topicId}`, append));
      router.push(`/study?subject=${destination.subjectId}&topic=${destination.topicId}&activity=quiz`);
    } else {
      save(append);
    }
    setIncorrectOnly(false);
    setConfiguring(false);
  }

  function record(id: string, points: string[]) {
    change(current => current.submitted || current.checkedQuestions?.[question.id]
      ? { ...current, selfAssessment: { ...current.selfAssessment, [id]: points } } : current, true);
  }

  function submit() {
    change(current => ({ ...current, submitted: true }));
    setConfirming(false);
  }

  const answeredCount = questions.filter(answered).length;
  const total = summariseQuiz(questions, attempt);
  const evidence = diagnostic ? diagnosticEvidence(questions, attempt) : undefined;
  const allSingleChoice = questions.every(item => item.type === 'multiple-choice' && maxMarks(item) === 1);
  const topicName = (topicId: string) => Object.values(state.graphs).flatMap(graph => graph.topics).find(topic => topic.id === topicId)?.title ??
    initialTopics.find(topic => topic.id === topicId)?.title ?? 'Topic';
  return <div className="stack activity-content">
    <div className="row spread wrap"><h3>{attempt.submitted ? (diagnostic ? 'Diagnostic results' : 'Quiz results') : mode === 'Exam' ? 'Exam quiz' : mode === 'Diagnostic' ? 'Sample diagnostic' : 'Practice quiz'}</h3>
      {!guidedPreset && !diagnosticTopics && <button className="button small" onClick={() => setConfiguring(true)}><SlidersHorizontal size={16} /> Configure quiz</button>}
    </div>
    {progress.attempts.length > 1 && <label className="quiz-attempt">Saved attempts<select value={attempt.id} onChange={event => {
      const id = Number(event.target.value);
      setIncorrectOnly(false);
      save(previous => ({ ...previous, activeQuizAttempt: id }));
    }}>{progress.attempts.map(item => <option key={item.id} value={item.id}>Attempt {item.id} · {item.mode ?? 'Practice'} · {item.submitted ? 'Submitted' : 'Draft'}</option>)}</select></label>}
    {!question ? <State>No saved questions are available for this attempt.</State> : attempt.submitted ? <>
      {allSingleChoice && !diagnostic && <State kind="success">{total.automatic} of {questions.length} correct · {Math.round(total.automatic / questions.length * 100)}%</State>}
      <div className="quiz-result-metrics">
        <div><small>Available marks</small><strong>{total.maximum}</strong></div>
        <div><small>Automatically awarded</small><strong>{total.automatic}</strong></div>
        <div><small>Self-assessed</small><strong>{total.written}</strong></div>
        <div><small>Pending assessment</small><strong>{total.pending}</strong></div>
      </div>
      {evidence ? <State>{evidence.assessed ? `${evidence.earned} of ${evidence.assessed} assessed marks · ${evidence.available} available` : 'Insufficient evidence for an overall score.'}{evidence.pending ? ` ${evidence.pending} written marks pending self-assessment.` : ''}</State>
        : total.pending ? <State>{total.pending} written marks are pending. Assess your written responses to complete the score.</State> : !allSingleChoice && <State kind="success">Overall score · {total.automatic + total.written}/{total.maximum} marks{total.written > 0 || Object.keys(attempt.selfAssessment ?? {}).length ? ' (includes self-assessed marks)' : ''}</State>}
      <div className="row wrap"><button className="button" onClick={() => setIncorrectOnly(!incorrectOnly)} aria-pressed={incorrectOnly}>{incorrectOnly ? 'Show all answers' : 'Review incorrect answers'}</button><button className="button" onClick={() => newAttempt(attempt.questionIds)}>Retry quiz</button></div>
      {!incorrectOnly && diagnostic && <section className="quiz-topic-results stack"><h4>Revision priorities</h4>
        <p>Sample suggestions from this attempt. Your mastery history and study plan stay separate.</p>
        {(diagnosticTopics ?? [...new Set(questions.map(item => item.topicId))].map(id => ({ id, title: topicName(id) }))).map(topic => {
          const detail = diagnosticEvidence(questions.filter(item => item.topicId === topic.id), attempt);
          const label = !detail.assessed ? 'Insufficient evidence' : detail.earned / detail.assessed >= 0.8 ? 'Stronger topic' : 'Revise next';
          return <div className="reading" key={topic.id}><strong>{topic.title} · {label}</strong><p>{detail.assessed ? `${detail.earned}/${detail.assessed} assessed marks` : 'Not assessed'}{detail.pending ? ` · ${detail.pending} written marks pending` : ''}{detail.assessed > 0 && detail.assessed < detail.available ? ' · Partial evidence' : ''}</p></div>;
        })}
        <Link className="button primary" href={`/study?subject=${subjectId}`}>Review subject materials</Link>
      </section>}
      {!incorrectOnly && !diagnostic && <div className="quiz-topic-results"><h4>Topic performance</h4>{[...new Set(questions.map(item => item.topicId))].map(id => {
        const score = summariseQuiz(questions.filter(question => question.topicId === id), attempt);
        return <p key={id}>{topicName(id)} · {score.automatic} automatic, {score.written} self-assessed, {score.pending} pending / {score.maximum} marks</p>;
      })}</div>}
      {questions.filter(item => !incorrectOnly || assess(item, attempt).incorrect).map(item => {
        const score = assess(item, attempt);
        return <details className="quiz-answer-review" key={`${item.id}:${incorrectOnly}`} open={incorrectOnly || undefined}>
          <summary><span>{item.prompt}</span><small>{questionTypes[item.type]} · {score.maximum > score.pending ? `${score.automatic + score.written}/${score.maximum - score.pending} assessed` : 'Unassessed'}{score.pending ? ` · ${score.pending} pending` : ''}</small></summary>
          <QuestionFeedback question={item} attempt={attempt} onAssess={record} />
        </details>;
      })}
      {incorrectOnly && !questions.some(item => assess(item, attempt).incorrect) && <p>No incorrect objective answers.</p>}
    </> : <>
      <div className="row spread wrap"><span className="quiet">Question {index + 1} of {questions.length} · Attempt {attempt.id}</span>{deferred && <span className="quiet">{answeredCount} answered · {questions.length - answeredCount} unanswered</span>}</div>
      {diagnostic && <Progress label="Diagnostic progress" value={Math.round(answeredCount * 100 / questions.length)} />}
      {deferred && <div className="row wrap" aria-label="Exam questions">{questions.map((item, position) => <button key={item.id} className="button small quiz-jump" aria-current={position === index ? 'step' : undefined} aria-label={`Question ${position + 1}, ${answered(item) ? 'answered' : 'unanswered'}`} onClick={() => change(current => ({ ...current, cursor: item.id }))}>{position + 1}{answered(item) && <Check size={12} />}</button>)}</div>}
      <QuestionFields question={question} attempt={attempt} disabled={!deferred && checked} onChange={(id, value) => change(current =>
        !deferred && current.checkedQuestions?.[question.id] ? current : { ...current, cursor: question.id, responses: { ...current.responses, [id]: value } })} />
      {!deferred && (checked
        ? <QuestionFeedback question={question} attempt={attempt} onAssess={record} />
        : <button className="button primary" disabled={!answered(question)} onClick={() => change(current => ({ ...current, cursor: question.id, checkedQuestions: { ...current.checkedQuestions, [question.id]: true } }))}>Check answer</button>)}
      <div className="row wrap"><button className="button small" disabled={index === 0} onClick={() => change(current => ({ ...current, cursor: questions[index - 1].id }))}><ChevronLeft size={16} /> Previous question</button>
        {index < questions.length - 1 && <button className="button small" disabled={!deferred && !checked} onClick={() => change(current => ({ ...current, cursor: questions[index + 1].id }))}>Next question <ChevronRight size={16} /></button>}
        {readyToSubmit && <button className="button primary" onClick={() => deferred && answeredCount < questions.length ? setConfirming(true) : submit()}>{diagnostic ? 'Submit diagnostic' : 'Submit quiz'} <Check size={17} /></button>}
      </div>
    </>}
    {configuring && <QuizConfiguration demo={state} subjectId={subjectId} topicId={topicId} topicIds={resource.topicIds} onClose={() => setConfiguring(false)} onStart={newAttempt} />}
    {confirming && <Dialog title={diagnostic ? "Submit unfinished diagnostic?" : "Submit unfinished exam?"} onClose={() => setConfirming(false)}><div className="stack page-gap"><p>{questions.length - answeredCount} unanswered {questions.length - answeredCount === 1 ? 'question remains' : 'questions remain'}. Submitting locks this attempt.</p><div className="row wrap"><button className="button" onClick={() => setConfirming(false)}>Keep working</button><button className="button primary" onClick={submit}>{diagnostic ? 'Submit diagnostic' : 'Submit exam'}</button></div></div></Dialog>}
  </div>;
}

function QuizConfiguration({ demo, subjectId, topicId, topicIds: initialTopicIds, onClose, onStart }: { demo: Demo; subjectId: string; topicId: string; topicIds?: string[]; onClose: () => void; onStart: (ids: string[], mode: QuizMode, destination: { subjectId: string; topicId: string }) => void }) {
  const [subject, setSubject] = useState(subjectId);
  const [topicIds, setTopicIds] = useState(initialTopicIds ?? [topicId]);
  const [included, setIncluded] = useState(types);
  const [difficulty, setDifficulty] = useState<Difficulty | 'Mixed'>('Mixed');
  const [mode, setMode] = useState<QuizMode>('Practice');
  const [count, setCount] = useState(5);
  const selectedSubject = demo.subjects.find(item => item.id === subject);
  const topics = useMemo(() => selectedSubject ? (demo.graphs[subject] ?? seedGraph(selectedSubject)).topics.filter(topic => learningResource(subject, topic.id)) : [], [demo.graphs, selectedSubject, subject]);
  const selectedTopics = new Set(topics.filter(topic => topicIds.includes(topic.id)).map(topic => topic.id));
  const matches = bank.filter(question => question.subjectId === subject && selectedTopics.has(question.topicId) && included.includes(question.type) && (difficulty === 'Mixed' || question.difficulty === difficulty));
  const ordered: QuizQuestion[] = [];
  const buckets = types.map(type => matches.filter(question => question.type === type));
  for (let index = 0; index < matches.length; index++) {
    for (const bucket of buckets) if (bucket[index]) ordered.push(bucket[index]);
  }
  const quantity = Math.min(count, matches.length);
  function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!quantity) return;
    const chosen = ordered.slice(0, quantity);
    const anchor = chosen.find(question => question.topicId === topicId) ?? chosen[0];
    onStart(chosen.map(question => question.id), mode, { subjectId: subject, topicId: anchor.topicId });
  }
  return <Dialog title="Configure quiz" onClose={onClose}><form className="stack page-gap quiz-config" onSubmit={start}>
    <label>Quiz subject<select value={subject} onChange={event => {
      const id = event.target.value;
      const next = demo.subjects.find(item => item.id === id);
      setSubject(id);
      setTopicIds(next ? (demo.graphs[id] ?? seedGraph(next)).topics.filter(topic => learningResource(id, topic.id)).slice(0, 1).map(topic => topic.id) : []);
    }}>{demo.subjects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
    <fieldset><legend>Topics</legend><div className="quiz-checks">{topics.map(topic => <label key={topic.id}><input type="checkbox" checked={topicIds.includes(topic.id)} onChange={event => setTopicIds(previous => event.target.checked ? [...previous, topic.id] : previous.filter(id => id !== topic.id))} />{topic.title}</label>)}</div>{!topics.length && <p>No seeded questions for this subject.</p>}</fieldset>
    <fieldset><legend>Question types</legend><div className="quiz-checks">{types.map(type => <label key={type}><input type="checkbox" checked={included.includes(type)} onChange={event => setIncluded(previous => event.target.checked ? [...previous, type] : previous.filter(item => item !== type))} />{questionTypes[type]}</label>)}</div></fieldset>
    <div className="quiz-config-grid"><label>Number of questions<input type="number" min={1} max={30} required value={count || ''} onChange={event => setCount(Number(event.target.value))} /></label>
      <label>Difficulty<select value={difficulty} onChange={event => setDifficulty(event.target.value as typeof difficulty)}>{['Mixed', 'Easy', 'Medium', 'Hard'].map(item => <option key={item}>{item}</option>)}</select></label></div>
    <label>Quiz mode<select value={mode} onChange={event => setMode(event.target.value as QuizMode)}><option>Practice</option><option>Exam</option><option>Diagnostic</option></select></label>
    <p role="status">{matches.length} matching seeded {matches.length === 1 ? 'question' : 'questions'}.{count > matches.length ? ' The seed bank cannot fill the requested count.' : ''}</p>
    <button className="button primary" type="submit" disabled={quantity < 1}>Start {quantity} {quantity === 1 ? 'question' : 'questions'}</button>
  </form></Dialog>;
}
