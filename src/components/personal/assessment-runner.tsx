'use client';

import Link from 'next/link';
import { Check, ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { answersReady, maxMarks, parts, questionTypes, type QuizQuestion, type Response } from '@/lib/assessment';
import { partKey, toQuizQuestion, topicBreakdown, type AttemptView } from '@/lib/assessments/model';
import { QuestionFeedback, QuestionFields } from '@/components/quiz-question';
import { SourceList } from '@/components/notes-view';
import { Dialog, Progress, State } from '@/components/ui';
import { RewardNote } from '@/components/progress-summary';
import type { Reward } from '@/lib/gamification/rules';

type Responses = Record<string, Record<string, Response>>;
type Request = <T>(params: string, body?: object) => Promise<T>;

// Runs one saved attempt: practice quizzes check each question as they go; diagnostics reveal nothing until submitted.
// Answers are saved to the server, so leaving and returning resumes where the student stopped.
export function AssessmentRunner({ subject, attemptId, request, onExit, onRetake, onChange }: {
  subject: string; attemptId: string; request: Request; onExit: () => void; onRetake: (assessment: string) => void; onChange?: () => void;
}) {
  const [view, setView] = useState<AttemptView | null>(null);
  const [responses, setResponses] = useState<Responses>({});
  const [index, setIndex] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [incorrectOnly, setIncorrectOnly] = useState(false);
  const [notice, setNotice] = useState('');
  const [reward, setReward] = useState<Reward | null>(null);
  const dirty = useRef<Set<string>>(new Set());

  const load = useCallback(async (position?: 'resume') => {
    try {
      const next = await request<AttemptView>(`&attempt=${attemptId}`);
      setView(next);
      const saved: Responses = {};
      for (const answer of next.answers) if (answer.response !== null && answer.response !== undefined) (saved[answer.question] ??= {})[answer.part] = answer.response as Response;
      setResponses(saved);
      if (position === 'resume') {
        const practice = next.attempt.mode === 'practice';
        const first = next.questions.findIndex(question => practice ? !next.keys[question.id] : !saved[question.id]);
        setIndex(Math.max(0, first));
      }
      setError('');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'This attempt could not be loaded.'); }
  }, [attemptId, request]);
  useEffect(() => { const handle = window.setTimeout(() => { void load('resume'); }, 0); return () => window.clearTimeout(handle); }, [load]);

  const pending = useCallback(() => Object.fromEntries([...dirty.current].map(id => [id, responses[id] ?? {}])), [responses]);
  const persist = useCallback(async () => {
    if (!view || view.attempt.submittedAt || !dirty.current.size) return;
    const body = pending();
    dirty.current.clear();
    try { await request('&action=save', { attempt: attemptId, responses: body }); }
    catch (cause) { Object.keys(body).forEach(id => dirty.current.add(id)); setError(cause instanceof Error ? cause.message : 'Your answers could not be saved.'); }
  }, [attemptId, pending, request, view]);
  // Saves a few seconds after typing stops, and when moving between questions.
  useEffect(() => { const handle = window.setTimeout(() => { void persist(); }, 2500); return () => window.clearTimeout(handle); }, [responses, persist]);

  if (!view) return error ? <State kind="error">{error}</State> : <State kind="loading">Loading assessment…</State>;
  const practice = view.attempt.mode === 'practice';
  const submitted = !!view.attempt.submittedAt;
  const quiz = view.questions.map(row => toQuizQuestion(row, view.keys[row.id]));
  const flat: Record<string, Response> = {};
  for (const [question, byPart] of Object.entries(responses)) for (const [part, value] of Object.entries(byPart)) flat[part === 'main' ? question : `${question}:${part}`] = value;
  const fields = { responses: flat };
  const marks = Object.fromEntries(view.answers.filter(answer => answer.status !== 'saved').map(answer => [answer.part === 'main' ? answer.question : `${answer.question}:${answer.part}`, answer]));
  const isChecked = (question: QuizQuestion) => !!view.keys[question.id];
  const answered = (question: QuizQuestion) => parts(question).every(part => answersReady(part, flat[part.id]));
  const answeredCount = quiz.filter(answered).length;
  const question = quiz[index];
  const checked = question && isChecked(question);
  const title = view.assessment.kind === 'quiz' ? 'Practice quiz' : 'Diagnostic';

  function change(id: string, value: Response) {
    if (!question || (practice && checked)) return;
    const part = partKey(question.id, id);
    dirty.current.add(question.id);
    setResponses(previous => ({ ...previous, [question.id]: { ...previous[question.id], [part]: value } }));
  }
  async function act(message: string, action: () => Promise<void>) {
    if (busy) return;
    setBusy(message); setError('');
    try { await action(); } catch (cause) { setError(cause instanceof Error ? cause.message : 'This action could not be completed.'); }
    finally { setBusy(''); }
  }
  const go = (position: number) => { void persist(); setIndex(position); };
  const check = () => act('Checking…', async () => {
    dirty.current.delete(question.id);
    await request('&action=check', { attempt: attemptId, question: question.id, responses: { [question.id]: responses[question.id] ?? {} } });
    await load();
  });
  const mark = () => act('Marking your written answers… this can take up to a minute.', async () => {
    setNotice('');
    try {
      const result = await request<{ status: 'complete' | 'partial'; message?: string }>('&action=mark', { attempt: attemptId });
      if (result.message) setNotice(result.message);
    } finally { await load(); }
  });
  const submit = () => act('Submitting…', async () => {
    setConfirming(false);
    dirty.current.clear();
    const result = await request<{ reward?: Reward | null }>('&action=submit', { attempt: attemptId, responses });
    setReward(result.reward ?? null);
    await load();
    onChange?.();
  });

  if (submitted) {
    const summary = view.attempt.summary ?? { earned: 0, assessed: 0, pending: 0, unanswered: 0, available: 0, aiAssessed: 0, review: 0 };
    const waiting = view.answers.filter(answer => answer.status === 'pending');
    const failed = waiting.some(answer => answer.markingFailure);
    const breakdown = topicBreakdown(view);
    const incorrect = (item: QuizQuestion) => parts(item).some(part => marks[part.id]?.status === 'marked' && (marks[part.id].marks ?? 0) < maxMarks(part));
    const study = (topic: string, activity: string) => `/account/study?subject=${subject}&topic=${topic}&activity=${activity}`;
    return <div className="stack activity-content">
      <div className="row spread wrap"><h3>{view.assessment.kind === 'quiz' ? 'Quiz results' : 'Diagnostic results'}</h3><button className="button small" onClick={onExit}><ChevronLeft size={16} /> Back</button></div>
      <RewardNote reward={reward} />
      <div className="quiz-result-metrics">
        <div><small>Available marks</small><strong>{summary.available}</strong></div>
        <div><small>Marked</small><strong>{summary.earned}/{summary.assessed}</strong></div>
        <div><small>Awaiting marking</small><strong>{summary.pending}</strong></div>
        <div><small>Unanswered</small><strong>{summary.unanswered}</strong></div>
      </div>
      <State kind={summary.assessed ? 'success' : undefined}>{summary.assessed
        ? `${summary.pending ? 'Provisional result' : 'Result'} · ${summary.earned} of ${summary.assessed} marked marks (${Math.round(summary.earned / summary.assessed * 100)}%).`
        : 'No answers have been marked yet, so there is no result.'}
        {summary.pending ? ` ${summary.pending} written ${summary.pending === 1 ? 'mark is' : 'marks are'} awaiting marking and not counted.` : ''}
        {summary.aiAssessed ? ` ${summary.aiAssessed} of the marked marks used AI-assisted marking.` : ''}</State>
      {waiting.length > 0 && <div className="reading stack">
        <strong>{waiting.length} written {waiting.length === 1 ? 'answer is' : 'answers are'} awaiting marking</strong>
        <p>Mark them against their criteria to complete your result. Your answers, the questions, the criteria and the linked passages are sent to an external AI service. Marks are a guide, not an official mark scheme.</p>
        {failed && <small className="quiet">The last marking attempt did not finish for some answers. Your answers and any marks so far are saved.</small>}
        <div className="row wrap"><button className="button primary" disabled={!!busy} onClick={() => void mark()}>{failed ? 'Retry marking' : 'Mark written answers'}</button></div>
      </div>}
      {busy && <State kind="loading">{busy}</State>}
      {error && <State kind="error">{error}</State>}
      {notice && <State>{notice}</State>}
      {summary.review > 0 && <p className="quiet">{summary.review} marked {summary.review === 1 ? 'answer was' : 'answers were'} flagged for review because the marker was unsure.</p>}
      <p className="quiet">This is the result of one attempt, not your long-term mastery.</p>
      {view.assessment.kind === 'diagnostic' && <div className="reading stack"><strong>What happens next</strong>
        <p>{breakdown.filter(topic => topic.assessed > 0).length} of {breakdown.length} {breakdown.length === 1 ? 'topic has' : 'topics have'} marked answers{breakdown.some(topic => topic.pending > 0) ? `; ${breakdown.filter(topic => topic.pending > 0).length} still ${breakdown.filter(topic => topic.pending > 0).length === 1 ? 'has' : 'have'} written answers waiting for marking, which are not counted as wrong` : ''}. Your study plan now uses these marked results: topics to revise come up sooner, and topics you know well are checked again later.</p>
        <div className="row wrap"><Link className="button primary" href="/account">View your study plan</Link><Link className="button" href="/account/study?mode=guided">Continue studying</Link></div></div>}
      <div className="row wrap"><button className="button" aria-pressed={incorrectOnly} onClick={() => setIncorrectOnly(!incorrectOnly)}>{incorrectOnly ? 'Show all answers' : 'Review incorrect answers'}</button>
        <button className="button" onClick={() => onRetake(view.assessment.id)}><RotateCcw size={16} /> {view.assessment.kind === 'quiz' ? 'Retake quiz' : 'Retake diagnostic'}</button></div>
      {!incorrectOnly && <section className="quiz-topic-results stack"><h4>{view.assessment.kind === 'quiz' ? 'Topic performance' : 'Revision priorities'}</h4>
        {breakdown.map(topic => <div className="reading" key={topic.id ?? topic.title}><strong>{topic.title} · {topic.label}</strong>
          <p>{topic.assessed ? `${topic.earned}/${topic.assessed} marked` : 'No marked evidence yet'}{topic.pending ? ` · ${topic.pending} awaiting marking` : ''}{topic.unanswered ? ` · ${topic.unanswered} unanswered` : ''}</p>
          {topic.id && topic.label !== 'Secure in this attempt' && <div className="row wrap">
            <Link className="text-link" href={study(topic.id, 'notes')}>{view.topics.find(item => item.id === topic.id)?.hasNotes ? 'Open notes' : 'Create notes'}</Link>
            <Link className="text-link" href={study(topic.id, 'flashcards')}>{view.topics.find(item => item.id === topic.id)?.hasCards ? 'Flashcards' : 'Create flashcards'}</Link></div>}
        </div>)}
        <p className="quiet">{view.assessment.kind === 'diagnostic' ? 'Topics without marked evidence are not ranked. ' : ''}Marked answers now count towards topic mastery on the Subjects page; pending and unanswered marks do not.</p>
      </section>}
      {quiz.filter(item => !incorrectOnly || incorrect(item)).map((item, position) => {
        const row = view.questions.find(entry => entry.id === item.id)!;
        const earned = parts(item).reduce((sum, part) => sum + (marks[part.id]?.status === 'marked' ? marks[part.id].marks ?? 0 : 0), 0);
        const assessed = parts(item).reduce((sum, part) => sum + (marks[part.id]?.status === 'marked' ? maxMarks(part) : 0), 0);
        const waitingPart = parts(item).some(part => marks[part.id]?.status === 'pending');
        const byAi = parts(item).some(part => marks[part.id]?.markedBy === 'ai');
        return <details className="quiz-answer-review" key={`${item.id}:${incorrectOnly}`} open={incorrectOnly || undefined}>
          <summary><span>{position + 1}. {item.prompt}</span><small>{questionTypes[item.type]} · {row.topic_title} · {assessed ? `${earned}/${assessed} marked` : waitingPart ? 'Awaiting marking' : 'Unanswered'}{waitingPart && assessed ? ' · part awaiting marking' : ''}{byAi ? ' · AI-assisted' : ''}</small></summary>
          <QuestionFeedback question={item} attempt={fields} marks={marks} />
          {row.sources.length > 0 && <SourceList sources={row.sources} />}
        </details>;
      })}
      {incorrectOnly && !quiz.some(incorrect) && <p>No incorrect marked answers.</p>}
    </div>;
  }

  return <div className="stack activity-content">
    <div className="row spread wrap"><h3>{title}</h3><button className="button small" onClick={() => { void persist(); onExit(); }}><ChevronLeft size={16} /> Save and leave</button></div>
    {error && <State kind="error">{error}</State>}
    <div className="row spread wrap"><span className="quiet">Question {index + 1} of {quiz.length}</span><span className="quiet">{practice ? `${quiz.filter(isChecked).length} checked` : `${answeredCount} answered · ${quiz.length - answeredCount} unanswered`}</span></div>
    {!practice && <Progress label="Diagnostic progress" value={Math.round(answeredCount * 100 / Math.max(1, quiz.length))} />}
    <div className="row wrap" aria-label="Questions">{quiz.map((item, position) => <button key={item.id} className="button small quiz-jump" aria-current={position === index ? 'step' : undefined}
      aria-label={`Question ${position + 1}, ${(practice ? isChecked(item) : answered(item)) ? (practice ? 'checked' : 'answered') : 'not answered'}`} onClick={() => go(position)}>{position + 1}{(practice ? isChecked(item) : answered(item)) && <Check size={12} />}</button>)}</div>
    {question && <>
      <p className="quiet">{view.questions[index].topic_title}</p>
      <QuestionFields question={question} attempt={fields} disabled={practice && checked} onChange={change} />
      {practice && (checked ? <><QuestionFeedback question={question} attempt={fields} marks={marks} />{view.questions[index].sources.length > 0 && <SourceList sources={view.questions[index].sources} />}</>
        : <button className="button primary" disabled={!answered(question) || !!busy} onClick={() => void check()}>Check answer</button>)}
    </>}
    {busy && <State kind="loading">{busy}</State>}
    <div className="row wrap"><button className="button small" disabled={index === 0} onClick={() => go(index - 1)}><ChevronLeft size={16} /> Previous question</button>
      {index < quiz.length - 1 && <button className="button small" onClick={() => go(index + 1)}>Next question <ChevronRight size={16} /></button>}
      {(index === quiz.length - 1 || !practice) && <button className="button primary" disabled={!!busy} onClick={() => answeredCount < quiz.length ? setConfirming(true) : void submit()}>
        {practice ? 'Finish quiz' : 'Submit diagnostic'} <Check size={17} /></button>}
    </div>
    {!practice && <p className="quiet">Answers and explanations appear after you submit. Your answers are saved as you go.</p>}
    {confirming && <Dialog title={practice ? 'Finish with unanswered questions?' : 'Submit unfinished diagnostic?'} onClose={() => setConfirming(false)}><div className="stack page-gap">
      <p>{quiz.length - answeredCount} unanswered {quiz.length - answeredCount === 1 ? 'question remains' : 'questions remain'}. Unanswered questions are reported separately and are not marked as incorrect. Submitting locks this attempt.</p>
      <div className="row wrap"><button className="button" onClick={() => setConfirming(false)}>Keep working</button><button className="button primary" onClick={() => void submit()}>{practice ? 'Finish quiz' : 'Submit diagnostic'}</button></div>
    </div></Dialog>}
  </div>;
}
