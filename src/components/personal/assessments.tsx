'use client';

import Link from 'next/link';
import { ListChecks, Play, RotateCcw, Sparkles, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { questionTypes, type QuestionType } from '@/lib/assessment';
import { allTypes, assessmentLimits, difficulties, type AssessmentKind, type AssessmentList, type AssessmentListItem } from '@/lib/assessments/model';
import { State } from '@/components/ui';
import { AssessmentRunner } from './assessment-runner';

const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const dated = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

export function useAssessmentRequest(subject: string) {
  return useCallback(async <T,>(params: string, body?: object): Promise<T> => {
    const response = await fetch(`/account/study/assessments?subject=${subject}${params}`, {
      cache: 'no-store', method: body ? 'POST' : 'GET', ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(result.limit === 'daily' && result.availableAt
        ? `Generation limit reached. Your next generation is available at ${when(result.availableAt)}.`
        : result.error || 'Assessments are temporarily unavailable.');
    }
    return result as T;
  }, [subject]);
}

function Allowance({ allowance }: { allowance: AssessmentList['allowance'] }) {
  if (!allowance) return null;
  return <p className="quiet">{allowance.used < allowance.limit
    ? `${allowance.limit - allowance.used} of ${allowance.limit} generations available today. Notes, flashcards and assessments share this allowance.`
    : allowance.availableAt ? `No generations left for now. Your next generation is available at ${when(allowance.availableAt)}.` : 'No generations left for now.'}</p>;
}

function SavedList({ items, busy, onOpen, onRetake, onArchive }: {
  items: AssessmentListItem[]; busy: boolean; onOpen: (item: AssessmentListItem, attempt?: string) => void; onRetake: (item: AssessmentListItem) => void; onArchive: (item: AssessmentListItem) => void;
}) {
  return <div className="stack">{items.map(item => <article key={item.id} className="reading stack">
    <div className="row spread wrap"><strong>{item.title}</strong><small className="quiet">{item.questionCount} questions · {item.marks} marks · {dated(item.createdAt)}</small></div>
    {item.kind === 'diagnostic' && <small className="quiet">{item.topics.join(' · ')}</small>}
    <small>{item.lastAttempt ? `Last result · ${item.lastAttempt.summary.assessed ? `${item.lastAttempt.summary.earned}/${item.lastAttempt.summary.assessed} marked` : 'nothing marked yet'}${item.lastAttempt.summary.pending ? ` · ${item.lastAttempt.summary.pending} awaiting marking` : ''}` : item.openAttempt ? 'In progress' : 'Not started'}</small>
    <div className="row wrap">
      {item.openAttempt ? <button className="button small primary" disabled={busy} onClick={() => onOpen(item)}><Play size={15} /> Resume</button>
        : !item.lastAttempt && <button className="button small primary" disabled={busy} onClick={() => onOpen(item)}><Play size={15} /> Start</button>}
      {item.lastAttempt && <button className="button small" disabled={busy} onClick={() => onOpen(item, item.lastAttempt!.id)}>View results</button>}
      {item.lastAttempt && !item.openAttempt && <button className="button small" disabled={busy} onClick={() => onRetake(item)}><RotateCcw size={15} /> Retake</button>}
      <button className="button small" disabled={busy} aria-label={`Remove ${item.title}`} onClick={() => onArchive(item)}><Trash2 size={15} /> Remove</button>
    </div>
  </article>)}</div>;
}

function Formats({ value, onChange }: { value: QuestionType[]; onChange: (value: QuestionType[]) => void }) {
  return <fieldset><legend>Question formats</legend><div className="quiz-checks">{allTypes.map(type => <label key={type}><input type="checkbox" checked={value.includes(type)}
    onChange={event => onChange(event.target.checked ? [...value, type] : value.filter(item => item !== type))} />{questionTypes[type]}</label>)}</div>
    <small className="quiet">Studyspace chooses suitable formats from these for your material. Not every format appears in every assessment.</small></fieldset>;
}

// Shared list, generation and runner for one assessment kind.
function useAssessments(subject: string, kind: AssessmentKind, topic?: string, onChange?: () => void) {
  const request = useAssessmentRequest(subject);
  const [list, setList] = useState<AssessmentList | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');
  const load = useCallback(async () => {
    try { setList(await request<AssessmentList>(topic ? `&topic=${topic}&kind=${kind}` : `&kind=${kind}`)); setError(''); onChange?.(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Assessments are temporarily unavailable.'); }
  }, [request, topic, kind, onChange]);
  useEffect(() => { const handle = window.setTimeout(() => { void load(); }, 0); return () => window.clearTimeout(handle); }, [load]);
  async function run(message: string, action: () => Promise<void>) {
    if (busy) return;
    setBusy(message); setError(''); setNotice('');
    try { await action(); } catch (cause) { setError(cause instanceof Error ? cause.message : 'This action could not be completed.'); }
    finally { setBusy(''); }
  }
  const start = (assessment: string) => run('Opening…', async () => {
    const { attempt } = await request<{ attempt: string }>('&action=start', { assessment });
    setActive(attempt);
  });
  const generate = (body: object, regenerate: boolean) => run(kind === 'quiz' ? 'Generating your quiz… this can take up to a minute.' : 'Generating your diagnostic… this can take up to a minute.', async () => {
    const result = await request<{ status: 'applied' | 'existing'; assessment: string }>('&action=generate', { kind, ...body, regenerate });
    await load();
    const { attempt } = await request<{ attempt: string }>('&action=start', { assessment: result.assessment });
    if (result.status === 'existing') setNotice('You already have one with these settings, so it was opened without generating a new one.');
    setActive(attempt);
  });
  const archive = (item: AssessmentListItem) => run('Removing…', async () => { await request('&action=archive', { assessment: item.id }); await load(); });
  const runner = active && <AssessmentRunner key={active} subject={subject} attemptId={active} request={request}
    onExit={() => { setActive(null); void load(); }} onRetake={assessment => void start(assessment)} onChange={onChange} />;
  return { list, active, setActive, error, notice, busy, start, generate, archive, runner, load };
}

export function QuizPanel({ subject, topic, topicTitle, onChange }: { subject: string; topic: string; topicTitle: string; onChange?: () => void }) {
  const state = useAssessments(subject, 'quiz', topic, onChange);
  const [count, setCount] = useState<number>(assessmentLimits.quiz.default);
  const [difficulty, setDifficulty] = useState<typeof difficulties[number]>('Mixed');
  const [formats, setFormats] = useState<QuestionType[]>(allTypes);
  if (state.runner) return <>{state.notice && <State kind="success">{state.notice}</State>}{state.runner}</>;
  if (!state.list) return state.error ? <State kind="error">{state.error}</State> : <State kind="loading">Loading quizzes…</State>;
  const sources = state.list.topics.find(item => item.id === topic)?.sourceCount ?? 0;
  const submit = (event: FormEvent) => { event.preventDefault(); void state.generate({ topics: [topic], count, difficulty, formats }, false); };
  return <div className="stack">
    {state.error && <State kind="error">{state.error}</State>}
    {state.busy && <State kind="loading">{state.busy}</State>}
    {state.list.assessments.length > 0 && <><h3>Saved quizzes</h3>
      <SavedList items={state.list.assessments} busy={!!state.busy} onOpen={(item, attempt) => attempt ? state.setActive(attempt) : void state.start(item.id)}
        onRetake={item => void state.start(item.id)} onArchive={item => void state.archive(item)} /></>}
    {sources === 0 ? <State>This topic has no linked learning material yet. <Link className="text-link" href={`/account/subjects?subject=${subject}&tab=materials`}>Analyse a document that covers it</Link> to generate a quiz.</State>
      : <form className="stack" onSubmit={submit}>
        <h3>{state.list.assessments.length ? 'Generate another quiz' : 'Generate a practice quiz'}</h3>
        <p>Questions on {topicTitle} are written from this topic’s linked passages, with answers and explanations you can check as you go.</p>
        <div className="quiz-config-grid">
          <label>Questions<select value={count} onChange={event => setCount(Number(event.target.value))}>{Array.from({ length: assessmentLimits.quiz.max - assessmentLimits.quiz.min + 1 }, (_, index) => assessmentLimits.quiz.min + index).map(value => <option key={value}>{value}</option>)}</select></label>
          <label>Difficulty<select value={difficulty} onChange={event => setDifficulty(event.target.value as typeof difficulty)}>{difficulties.map(item => <option key={item}>{item}</option>)}</select></label>
        </div>
        <details className="personal-edit"><summary>More options</summary><Formats value={formats} onChange={setFormats} /></details>
        <p className="quiet">Selected source text is sent to an external AI service when you generate. Check questions against your sources.</p>
        <div className="row wrap"><button className="button primary" type="submit" disabled={!!state.busy || !formats.length}><Sparkles size={16} /> Generate quiz</button>
          {state.notice && <button className="button" type="button" disabled={!!state.busy} onClick={() => void state.generate({ topics: [topic], count, difficulty, formats }, true)}>Generate a different quiz anyway</button>}</div>
        <Allowance allowance={state.list.allowance} />
      </form>}
  </div>;
}

export function PersonalDiagnostic({ subject, subjectName }: { subject: string; subjectName: string }) {
  const state = useAssessments(subject, 'diagnostic');
  const [chosen, setChosen] = useState<string[] | null>(null);
  const [count, setCount] = useState<number | null>(null);
  const [difficulty, setDifficulty] = useState<typeof difficulties[number]>('Mixed');
  const [formats, setFormats] = useState<QuestionType[]>(allTypes);
  if (state.runner) return <section className="card stack">{state.notice && <State kind="success">{state.notice}</State>}{state.runner}</section>;
  if (!state.list) return <section className="card stack">{state.error ? <State kind="error">{state.error}</State> : <State kind="loading">Loading diagnostics…</State>}</section>;
  const eligible = state.list.topics.filter(topic => topic.sourceCount > 0);
  const selected = chosen ?? eligible.slice(0, assessmentLimits.diagnostic.topics).map(topic => topic.id);
  const suggested = Math.min(assessmentLimits.diagnostic.max, Math.max(assessmentLimits.diagnostic.min, selected.length * assessmentLimits.diagnostic.perTopic));
  const questions = Math.max(count ?? suggested, selected.length);
  const options = Array.from({ length: assessmentLimits.diagnostic.max - assessmentLimits.diagnostic.min + 1 }, (_, index) => assessmentLimits.diagnostic.min + index).filter(value => value >= selected.length);
  const body = { topics: selected, count: questions, difficulty, formats };
  return <section className="card stack">
    <div className="stack"><h2>{subjectName} diagnostic</h2><p>Answer questions across several topics to see which ones to revise first. Answers and explanations appear after you submit.</p></div>
    {state.error && <State kind="error">{state.error}</State>}
    {state.busy && <State kind="loading">{state.busy}</State>}
    {state.list.assessments.length > 0 && <><h3>Saved diagnostics</h3>
      <SavedList items={state.list.assessments} busy={!!state.busy} onOpen={(item, attempt) => attempt ? state.setActive(attempt) : void state.start(item.id)}
        onRetake={item => void state.start(item.id)} onArchive={item => void state.archive(item)} /></>}
    {eligible.length === 0 ? <State>No topics in this subject have linked learning material yet. <Link className="text-link" href={`/account/subjects?subject=${subject}&tab=materials`}>Analyse a document</Link> first.</State>
      : <form className="stack" onSubmit={event => { event.preventDefault(); void state.generate(body, false); }}>
        <h3>{state.list.assessments.length ? 'Generate another diagnostic' : 'Generate a diagnostic'}</h3>
        <fieldset><legend>Topics</legend><div className="quiz-checks">{state.list.topics.map(topic => <label key={topic.id}>
          <input type="checkbox" disabled={!topic.sourceCount || (!selected.includes(topic.id) && selected.length >= assessmentLimits.diagnostic.topics)} checked={selected.includes(topic.id)}
            onChange={event => setChosen(event.target.checked ? [...selected, topic.id] : selected.filter(id => id !== topic.id))} />{topic.title}{!topic.sourceCount && ' · no linked material'}</label>)}</div>
          <small className="quiet">Choose up to {assessmentLimits.diagnostic.topics} topics. Each selected topic gets at least one question.</small></fieldset>
        <div className="quiz-config-grid">
          <label>Questions<select value={questions} onChange={event => setCount(Number(event.target.value))}>{options.map(value => <option key={value}>{value}</option>)}</select></label>
          <label>Difficulty<select value={difficulty} onChange={event => setDifficulty(event.target.value as typeof difficulty)}>{difficulties.map(item => <option key={item}>{item}</option>)}</select></label>
        </div>
        <details className="personal-edit"><summary>More options</summary><Formats value={formats} onChange={setFormats} /></details>
        <p className="quiet">Selected source text is sent to an external AI service when you generate. Diagnostics up to {assessmentLimits.batchSize} questions use one request; larger ones use two.</p>
        <div className="row wrap"><button className="button primary" type="submit" disabled={!!state.busy || !selected.length || !formats.length}><ListChecks size={16} /> Generate diagnostic</button>
          {state.notice && <button className="button" type="button" disabled={!!state.busy} onClick={() => void state.generate(body, true)}>Generate a different diagnostic anyway</button>}</div>
        <Allowance allowance={state.list.allowance} />
      </form>}
    <Link className="text-link" href={`/account/study?subject=${subject}`}>Skip for now</Link>
  </section>;
}
