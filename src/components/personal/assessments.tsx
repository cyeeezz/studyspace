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

// One topic's practice quizzes, or with combined, quizzes covering exactly the chosen topics (a combined Free study
// session), each topic getting at least one question.
export function QuizPanel({ subject, topic, topicTitle, combined, onChange }: {
  subject: string; topic: string; topicTitle: string; combined?: { id: string; title: string }[]; onChange?: () => void;
}) {
  const state = useAssessments(subject, 'quiz', topic, onChange);
  const ids = combined?.map(item => item.id) ?? [topic];
  const minimum = Math.max(assessmentLimits.quiz.min, ids.length);
  const [count, setCount] = useState<number>(Math.max(assessmentLimits.quiz.default, ids.length));
  const [difficulty, setDifficulty] = useState<typeof difficulties[number]>('Mixed');
  const [formats, setFormats] = useState<QuestionType[]>(allTypes);
  if (state.runner) return <>{state.notice && <State kind="success">{state.notice}</State>}{state.runner}</>;
  if (!state.list) return state.error ? <State kind="error">{state.error}</State> : <State kind="loading">Loading quizzes…</State>;
  const missing = ids.filter(id => !(state.list!.topics.find(item => item.id === id)?.sourceCount)).map(id => combined?.find(item => item.id === id)?.title ?? topicTitle);
  const saved = combined ? state.list.assessments.filter(item => item.topicIds.length === ids.length && ids.every(id => item.topicIds.includes(id))) : state.list.assessments;
  const submit = (event: FormEvent) => { event.preventDefault(); void state.generate({ topics: ids, count, difficulty, formats }, false); };
  return <div className="stack">
    {state.error && <State kind="error">{state.error}</State>}
    {state.busy && <State kind="loading">{state.busy}</State>}
    {saved.length > 0 && <><h3>Saved quizzes</h3>
      <SavedList items={saved} busy={!!state.busy} onOpen={(item, attempt) => attempt ? state.setActive(attempt) : void state.start(item.id)}
        onRetake={item => void state.start(item.id)} onArchive={item => void state.archive(item)} /></>}
    {missing.length ? <State>{combined ? `${missing.join(', ')} ${missing.length === 1 ? 'has' : 'have'} no linked learning material yet.` : 'This topic has no linked learning material yet.'} <Link className="text-link" href={`/account/subjects?subject=${subject}&tab=materials`}>Analyse a document that covers {missing.length === 1 ? 'it' : 'them'}</Link>{combined ? ', or leave it out of this session,' : ''} to generate a quiz.</State>
      : <form className="stack" onSubmit={submit}>
        <h3>{saved.length ? 'Generate another quiz' : combined ? 'Generate a combined quiz' : 'Generate a practice quiz'}</h3>
        {combined ? <p>Questions cover {combined.map(item => item.title).join(', ')}, with at least one on each topic, written from each topic’s linked passages.</p>
          : <p>Questions on {topicTitle} are written from this topic’s linked passages, with answers and explanations you can check as you go.</p>}
        <div className="quiz-config-grid">
          <label>Questions<select value={count} onChange={event => setCount(Number(event.target.value))}>{Array.from({ length: assessmentLimits.quiz.max - minimum + 1 }, (_, index) => minimum + index).map(value => <option key={value}>{value}</option>)}</select></label>
          <label>Difficulty<select value={difficulty} onChange={event => setDifficulty(event.target.value as typeof difficulty)}>{difficulties.map(item => <option key={item}>{item}</option>)}</select></label>
        </div>
        <details className="personal-edit"><summary>More options</summary><Formats value={formats} onChange={setFormats} /></details>
        <p className="quiet">Selected source text is sent to an external AI service when you generate. Check questions against your sources.</p>
        <div className="row wrap"><button className="button primary" type="submit" disabled={!!state.busy || !formats.length}><Sparkles size={16} /> Generate quiz</button>
          {state.notice && <button className="button" type="button" disabled={!!state.busy} onClick={() => void state.generate({ topics: ids, count, difficulty, formats }, true)}>Generate a different quiz anyway</button>}</div>
        <Allowance allowance={state.list.allowance} />
      </form>}
  </div>;
}

// The diagnostic: an optional, one-off check across a subject's topics. The default includes every topic with
// learning material (up to the limit) at a standard length; topic choice, difficulty and formats are under Customise.
// Generation is always an explicit button; opening or resuming never generates or marks anything.
export function diagnosticLengths(topics: number) {
  const { min, max, perTopic } = assessmentLimits.diagnostic;
  const short = Math.min(max, Math.max(min, topics));
  const standard = Math.min(max, Math.max(short, topics * perTopic));
  return [{ label: 'Short', count: short }, { label: 'Standard', count: standard }, { label: 'Longer', count: max }]
    .filter((item, index, all) => item.count >= topics && all.findIndex(other => other.count === item.count) === index);
}

export function PersonalDiagnostic({ subject, subjectName }: { subject: string; subjectName: string }) {
  const state = useAssessments(subject, 'diagnostic');
  const [chosen, setChosen] = useState<string[] | null>(null);
  const [count, setCount] = useState<number | null>(null);
  const [difficulty, setDifficulty] = useState<typeof difficulties[number]>('Mixed');
  const [formats, setFormats] = useState<QuestionType[]>(allTypes);
  if (state.runner) return <section className="card stack">{state.notice && <State kind="success">{state.notice}</State>}{state.runner}</section>;
  if (!state.list) return <section className="card stack">{state.error ? <State kind="error">{state.error}</State> : <State kind="loading">Loading diagnostics…</State>}</section>;
  const limit = assessmentLimits.diagnostic.topics;
  const eligible = state.list.topics.filter(topic => topic.sourceCount > 0);
  const selected = chosen ?? eligible.slice(0, limit).map(topic => topic.id);
  const lengths = diagnosticLengths(selected.length);
  const standard = lengths.find(item => item.label === 'Standard') ?? lengths[0];
  const questions = Math.max(count && lengths.some(item => item.count === count) ? count : standard?.count ?? selected.length, selected.length);
  const body = { topics: selected, count: questions, difficulty, formats };
  const unfinished = state.list.assessments.find(item => item.openAttempt);
  const withoutMaterial = state.list.topics.length - eligible.length;
  return <section className="card stack">
    <div className="stack"><h2>{subjectName} diagnostic</h2>
      <p>A diagnostic is a short, optional check across several topics. It shows what you already know and where to start, and your study plan uses the results. Answers and explanations appear after you submit.</p>
      <p className="quiet">Practice quizzes are different: open a topic’s Quiz tab to practise that one topic, with feedback as you go.</p></div>
    {state.error && <State kind="error">{state.error}</State>}
    {state.busy && <State kind="loading">{state.busy}</State>}
    {unfinished && <div className="reading stack"><strong>You have an unfinished diagnostic</strong><p className="quiet">{unfinished.title} · your answers so far are saved.</p>
      <div className="row wrap"><button className="button primary" disabled={!!state.busy} onClick={() => void state.start(unfinished.id)}><Play size={15} /> Resume diagnostic</button></div></div>}
    {eligible.length === 0 ? <State>No topics in this subject have learning material yet, so there is nothing to assess. <Link className="text-link" href={`/account/subjects?subject=${subject}&tab=materials`}>Analyse a document</Link> first.</State>
      : <form className="stack" onSubmit={event => { event.preventDefault(); void state.generate(body, false); }}>
        <h3>{state.list.assessments.length ? 'Start a new diagnostic' : 'Start a diagnostic'}</h3>
        <p>{chosen ? `${selected.length} chosen ${selected.length === 1 ? 'topic' : 'topics'}` : `All ${selected.length} ${selected.length === 1 ? 'topic' : 'topics'} with learning material`} · each gets at least one question.
          {!chosen && eligible.length > limit ? ` Up to ${limit} topics fit in one diagnostic, so the first ${limit} are included; choose others under Customise.` : ''}
          {withoutMaterial ? ` ${withoutMaterial} ${withoutMaterial === 1 ? 'topic has' : 'topics have'} no material yet and can’t be assessed.` : ''}</p>
        <fieldset><legend>Length</legend><div className="segmented glass" role="group" aria-label="Diagnostic length">{lengths.map(item =>
          <button key={item.label} type="button" aria-pressed={item.count === questions} onClick={() => setCount(item.count)}>{item.label} · {item.count} questions</button>)}</div></fieldset>
        <details className="personal-edit"><summary>Customise</summary><div className="stack">
          <fieldset><legend>Topics</legend><div className="quiz-checks">{state.list.topics.map(topic => <label key={topic.id}>
            <input type="checkbox" disabled={!topic.sourceCount || (!selected.includes(topic.id) && selected.length >= limit)} checked={selected.includes(topic.id)}
              onChange={event => setChosen(event.target.checked ? [...selected, topic.id] : selected.filter(id => id !== topic.id))} />{topic.title}{!topic.sourceCount && ' · no linked material'}</label>)}</div>
            <small className="quiet">Choose up to {limit} topics.</small></fieldset>
          <label>Difficulty<select value={difficulty} onChange={event => setDifficulty(event.target.value as typeof difficulty)}>{difficulties.map(item => <option key={item}>{item}</option>)}</select></label>
          <Formats value={formats} onChange={setFormats} />
        </div></details>
        <p className="quiet">Generating sends the selected topics’ source text to an external AI service and counts towards today’s generation allowance{questions > assessmentLimits.batchSize ? ' (this length needs two requests)' : ''}. Opening or resuming a saved diagnostic does neither.</p>
        <div className="row wrap"><button className="button primary" type="submit" disabled={!!state.busy || !selected.length || !formats.length}><ListChecks size={16} /> Generate diagnostic</button>
          {state.notice && <button className="button" type="button" disabled={!!state.busy} onClick={() => void state.generate(body, true)}>Generate a different diagnostic anyway</button>}</div>
        <Allowance allowance={state.list.allowance} />
      </form>}
    {state.list.assessments.length > 0 && <details className="personal-edit" open={!unfinished && state.list.assessments.length < 3}><summary>Previous diagnostics ({state.list.assessments.length})</summary>
      <SavedList items={state.list.assessments} busy={!!state.busy} onOpen={(item, attempt) => attempt ? state.setActive(attempt) : void state.start(item.id)}
        onRetake={item => void state.start(item.id)} onArchive={item => void state.archive(item)} /></details>}
    <Link className="text-link" href={`/account/study?subject=${subject}`}>Skip for now · you can take a diagnostic any time from Study</Link>
  </section>;
}
