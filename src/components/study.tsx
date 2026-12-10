'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowRight, BookOpen, Check, ChevronLeft, ChevronRight, Clock3, Layers, ListChecks } from 'lucide-react';
import { useRef, useState } from 'react';
import { useDemo } from './provider';
import { Progress, Segmented, State, TaskCard } from './ui';
import { type Subject, type Task } from '@/lib/demo';
import { seedGraph } from '@/lib/graph';
import { activities, activityComplete, activityLabels, applyProgress, assignedActivities, blankProgress, finishSession, assignedQuizPreset, ratings, type Activity, type SessionProgress } from '@/lib/learning';

import { DiagnosticPreview } from './diagnostic-preview';
import { StudyQuiz } from './study-quiz';
import { learningResource, taskResource, type Flashcard, type LearningResource } from '@/lib/resources';
import { attemptQuestions, withLegacyResponses } from '@/lib/quiz-bank';
import { summariseQuiz } from '@/lib/assessment';

const activityIcons = { Notes: BookOpen, Flashcards: Layers, Quiz: ListChecks };
type SaveProgress = (change: (current: SessionProgress) => SessionProgress) => void;

export function Study() {
  const { state } = useDemo();
  const params = useSearchParams();
  const initialTask = state.tasks.find(task => task.id === params.get('task')) ?? state.tasks.find(task => !task.done) ?? state.tasks[0];
  const wantedSubjectId = params.get('subject');
  const requested = activities.find(activity => activity.toLowerCase() === params.get('activity'));
  if (params.get('diagnostic') === '1') return <DiagnosticPreview suggestedSubject={wantedSubjectId} />;
  return <StudyView key={params.toString()} taskId={initialTask?.id ?? ''} subjectId={wantedSubjectId ?? initialTask?.subject ?? state.subjects[0]?.id ?? ''} topicId={params.get('topic') ?? ''} requested={requested} initialMode={wantedSubjectId ? 'Free study' : 'Guided study'} />;
}

function StudyView({ taskId, subjectId, topicId, initialMode, requested }: { taskId: string; subjectId: string; topicId: string; initialMode: string; requested?: Activity }) {
  const { state } = useDemo();
  const [mode, setMode] = useState(initialMode);
  const [activeTask, setTask] = useState(taskId);
  const [subjectIdValue, setSubject] = useState(subjectId);
  const [topicValue, setTopic] = useState(topicId);
  const guided = mode === 'Guided study';
  const task = guided ? state.tasks.find(task => task.id === activeTask) : undefined;
  const subject = state.subjects.find(subject => subject.id === (task?.subject ?? subjectIdValue));
  const topics = subject ? (state.graphs[subject.id] ?? seedGraph(subject)).topics : [];
  const topic = topicValue ? topics.find(topic => topic.id === topicValue) : topics[0];
  const resource = task ? taskResource(task) : subject && topic ? learningResource(subject.id, topic.id) : undefined;
  const title = guided ? task?.title : topic?.title;
  const progressKey = task?.id ?? `free:${subject?.id}:${topic?.id}`;
  return <>
    <div className="page-head row spread wrap"><div><h1>Study</h1><p>Work through a session or practise a topic independently.</p><Link className="text-link" href={`/study?diagnostic=1&subject=${subject?.id ?? ''}`}>Try a sample diagnostic</Link></div><Segmented options={['Guided study', 'Free study']} value={mode} onChange={setMode} label="Study mode" /></div>
    <div className="dashboard study-layout"><div className="stack">{title && subject ? <Lesson key={progressKey} progressKey={progressKey} resource={resource} title={title} subject={subject} task={task} requested={!guided ? requested : undefined} /> : <State>{subject && !guided ? 'No learning materials for this selection. Document processing and AI-generated resources are planned for a later milestone.' : 'Choose a task or topic to begin.'}</State>}</div>
    <aside className="stack"><h2>{guided ? 'Study sessions' : 'Choose a topic'}</h2>{guided ? state.tasks.map(item => {
      const owner = state.subjects.find(subject => subject.id === item.subject);
      return owner && <TaskCard key={item.id} task={item} subject={owner}><button className="button small" disabled={activeTask === item.id} onClick={() => setTask(item.id)}>{activeTask === item.id ? 'Session open' : 'Open session'}</button></TaskCard>;
    }) : <div className="card stack"><label>Subject<select value={subjectIdValue} onChange={event => { setSubject(event.target.value); setTopic(''); }}>{state.subjects.map(subject => <option key={subject.id} value={subject.id}>{subject.name}</option>)}</select></label><label>Topic<select value={topic?.id ?? ''} onChange={event => setTopic(event.target.value)}>{!topic && <option value="">{topics.length ? 'Choose a topic' : 'No topics'}</option>}{topics.map(topic => <option key={topic.id} value={topic.id}>{topic.title}</option>)}</select></label></div>}</aside></div>
  </>;
}

function Lesson({ progressKey, resource, title, subject, task, requested }: { progressKey: string; resource?: LearningResource; title: string; subject: Subject; task?: Task; requested?: Activity }) {
  const { state, update } = useDemo();
  const assigned = assignedActivities(task);
  const progress = state.progress[progressKey] ?? blankProgress;
  const remaining = assigned.filter(activity => !activityComplete(progress, activity, resource));
  const recommended = remaining.find(activity => progress.started[activity]) ?? remaining[0];
  const completed = assigned.length - remaining.length;
  const activityPanel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<Activity | 'Summary' | null>(requested ?? null);
  const current = open ?? (remaining.length === 0 && task ? 'Summary' : recommended ?? assigned[0]);
  const save: SaveProgress = change => update(data => applyProgress(data, progressKey, change));
  const saveCurrent: SaveProgress = change => { setOpen(current); save(change); };
  function select(activity: Activity) {
    setOpen(activity);
    save(previous => previous.started[activity] ? previous : { ...previous, started: { ...previous.started, [activity]: true } });
  }
  const next = remaining.find(activity => activity !== current);
  const currentComplete = current !== 'Summary' && activityComplete(progress, current, resource);
  const firstSubmitted = progress.attempts.find(attempt => attempt.submitted);
  const result = firstSubmitted && resource && summariseQuiz(attemptQuestions(firstSubmitted, resource), withLegacyResponses(firstSubmitted));
  return <section className="card lesson stack">
    <header className={`session-heading tone-${subject.colour}`}><div className="row spread wrap"><span className="session-subject">{subject.name} · {task ? 'Guided session' : 'Free study'}</span>{task && <span className="row quiet"><Clock3 size={15} /> {task.minutes} min</span>}</div><h2>{title}</h2>{resource && <p>{resource.objective}</p>}</header>
    {!resource ? <State>No sample resources for this topic. Document processing and AI-generated resources are planned for a later milestone.</State> : <>
      {task && <div className="session-overview stack"><div className="row spread wrap"><strong>Session progress</strong><span>{completed}/{assigned.length} activities complete</span></div><Progress value={Math.round(completed / assigned.length * 100)} label="Session progress" />
      {recommended && <div className="row spread wrap"><span className="quiet">Recommended next · {activityLabels[recommended]}</span>{progress.started[recommended] && <button className="text-link" onClick={() => { select(recommended); activityPanel.current?.focus(); }}>Resume study <ArrowRight size={15} /></button>}</div>}
      {task.done && completed < assigned.length && <State kind="success">This session was completed in the earlier demo. Activities are available for practice.</State>}</div>}
      <div className="activity-list" role="group" aria-label={task ? 'Assigned activities' : 'Study resources'}>{assigned.map(activity => {
        const Icon = activityIcons[activity];
        const status = activityComplete(progress, activity, resource) ? 'Completed' : progress.started[activity] ? 'In progress' : 'Not started';
        return <button key={activity} className="activity-button" aria-pressed={current === activity} onClick={() => select(activity)}><Icon size={18} /><span><strong>{activity}</strong><small>{status}</small></span></button>;
      })}</div>
      <div ref={activityPanel} className="stack" tabIndex={-1}>
      {current === 'Notes' && <div className="reading notes-body"><h3>Compiled notes</h3><p>{resource.notes}</p>{resource.code && <pre className="overflow-x-auto"><code>{resource.code}</code></pre>}{currentComplete ? <State kind="success">Notes reviewed.</State> : <button className="button primary" onClick={() => saveCurrent(previous => ({ ...previous, notesReviewed: true, started: { ...previous.started, Notes: true } }))}><Check size={17} /> Mark as reviewed</button>}</div>}
      {current === 'Flashcards' && <CardReview cards={resource.cards} progress={progress} save={saveCurrent} />}
      {current === 'Quiz' && <StudyQuiz resource={resource} progress={progress} save={saveCurrent} guidedPreset={task ? assignedQuizPreset(task) ?? 'standard' : undefined} />}
      </div>
      {task && currentComplete && <div className="row wrap session-footer">{next ? <button className="button primary" onClick={() => select(next)}>Continue to {next.toLowerCase()} <ArrowRight size={17} /></button> : <button className="button primary" onClick={() => setOpen('Summary')}>View session summary <ArrowRight size={17} /></button>}</div>}
      {task && current === 'Summary' && remaining.length === 0 && <div className="stack session-summary"><h3>Session summary</h3><ul className="list-clean">{assigned.map(activity => <li key={activity}><Check size={17} /> {activityLabels[activity]}</li>)}</ul>{assigned.includes('Flashcards') && <p>{Object.keys(progress.cardRatings).length} flashcards reviewed.</p>}{assigned.includes('Quiz') && result && <p>Quiz result · {result.automatic} automatic, {result.written} self-assessed / {result.maximum} marks{result.pending ? ` · ${result.pending} pending` : ''}.</p>}
      <State kind="success">{task.done ? 'Session complete. Your plan has been updated.' : 'All assigned activities are complete. Finish to update your study plan.'}</State>
      <div className="row wrap">{!task.done && <button className="button primary" onClick={() => update(data => finishSession(data, task.id))}>Finish session <Check size={17} /></button>}<Link className="button" href="/">Return to today’s plan <ArrowRight size={17} /></Link></div></div>}
      {task && current !== 'Summary' && !currentComplete && <p className="quiet">Finish session becomes available after all assigned activities are complete.</p>}
    </>}
  </section>;
}

function CardReview({ cards, progress, save }: { cards: Flashcard[]; progress: SessionProgress; save: SaveProgress }) {
  const unrated = cards.findIndex(card => !progress.cardRatings[card.id]);
  const [cursor, setCursor] = useState<number | null>(null);
  const [revealed, setRevealed] = useState(false);
  const reviewed = Object.keys(progress.cardRatings).length;
  const index = cursor ?? unrated;
  const card = cards[index];
  const currentRating = card && progress.cardRatings[card.id];
  function go(next: number | null) { setCursor(next); setRevealed(false); }
  return <div className="stack activity-content">
    <div className="row spread wrap"><h3>Flashcard review</h3><span className="quiet">{reviewed}/{cards.length} reviewed</span></div>
    <Progress value={Math.round(reviewed / cards.length * 100)} label="Flashcards reviewed" />
    {!card ? <><State kind="success">Review complete. You rated {reviewed} cards. {Object.values(progress.cardRatings).filter(rating => rating === 'Again').length} marked for future review.</State><button className="button" onClick={() => go(0)}>Revisit cards</button></> : <>
      <button className="flashcard" aria-pressed={revealed} onClick={() => setRevealed(!revealed)}><small>Card {index + 1} of {cards.length} · {revealed ? 'Answer' : 'Question'}</small><strong>{revealed ? card.back : card.front}</strong><span>{revealed ? 'Show question' : 'Reveal answer'}</span></button>
      {currentRating && <p className="quiet">Rating · {currentRating}</p>}
      {revealed && !currentRating && <div className="row wrap" aria-label="Rate this card">{ratings.map(rating => <button key={rating} className="button" onClick={() => {
        save(previous => previous.cardRatings[card.id] ? previous : { ...previous, started: { ...previous.started, Flashcards: true }, cardRatings: { ...previous.cardRatings, [card.id]: rating } });
        const next = cards.findIndex((item, i) => i > index && !progress.cardRatings[item.id]);
        go(next >= 0 ? next : null);
      }}>{rating}</button>)}</div>}
      <div className="row spread wrap"><button className="button small" disabled={index === 0} onClick={() => go(index - 1)}><ChevronLeft size={16} /> Previous card</button>{index < cards.length - 1 ? <button className="button small" onClick={() => go(index + 1)}>Next card <ChevronRight size={16} /></button> : unrated < 0 && <button className="button small" onClick={() => go(null)}>Review summary</button>}</div>
    </>}
  </div>;
}

