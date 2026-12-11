'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowRight, Check, Clock3 } from 'lucide-react';
import { useRef, useState } from 'react';
import { useDemo } from './provider';
import { Segmented, State, TaskCard } from './ui';
import { ActivityButtons, SessionHeading, SessionOverview, StudyColumns, StudyHead, TopicList, studyModes } from './study-layout';
import { SubjectTabs } from './subject-tabs';
import { MasteryBadge } from './mastery-view';
import { stateFor } from '@/lib/mastery/engine';
import { type Subject, type Task } from '@/lib/demo';
import { seedGraph } from '@/lib/graph';
import { activities, activityComplete, activityLabels, applyProgress, assignedActivities, blankProgress, finishSession, assignedQuizPreset, type Activity, type SessionProgress } from '@/lib/learning';
import { FlashcardReview } from './flashcard-review';
import { NotesBody } from './notes-view';

import { DiagnosticPreview } from './diagnostic-preview';
import { StudyQuiz } from './study-quiz';
import { learningResource, taskResource, type Flashcard, type LearningResource } from '@/lib/resources';
import { attemptQuestions, withLegacyResponses } from '@/lib/quiz-bank';
import { CombineTopics } from './combine-topics';
import { combineResources, combinedTopics } from '@/lib/study/combined';
import { summariseQuiz } from '@/lib/assessment';

type SaveProgress = (change: (current: SessionProgress) => SessionProgress) => void;

export function Study() {
  const { state } = useDemo();
  const params = useSearchParams();
  const initialTask = state.tasks.find(task => task.id === params.get('task')) ?? state.tasks.find(task => !task.done) ?? state.tasks[0];
  const wantedSubjectId = params.get('subject');
  const requested = activities.find(activity => activity.toLowerCase() === params.get('activity'));
  if (params.get('diagnostic') === '1') return <DiagnosticPreview suggestedSubject={wantedSubjectId} />;
  return <StudyView key={params.toString()} taskId={initialTask?.id ?? ''} subjectId={wantedSubjectId ?? 'all'} topicId={params.get('topic') ?? ''} topicIds={params.get('topics') ?? ''} requested={requested} initialMode={wantedSubjectId ? 'Free study' : 'Guided study'} />;
}

function StudyView({ taskId, subjectId, topicId, topicIds, initialMode, requested }: { taskId: string; subjectId: string; topicId: string; topicIds: string; initialMode: string; requested?: Activity }) {
  const { state } = useDemo();
  const [mode, setMode] = useState(initialMode);
  const [activeTask, setTask] = useState(taskId);
  const [subjectIdValue, setSubject] = useState(subjectId);
  const [topicValue, setTopic] = useState(topicId);
  // Combined Free study: two or more topics of the subject studied together.
  const [combinedValue, setCombined] = useState(topicIds);
  const guided = mode === 'Guided study';
  // The subject tab decides what is shown: its sessions in Guided study and its topics in Free study. Guided study
  // also has All subjects, which follows the whole sample plan.
  const all = guided && subjectIdValue === 'all';
  const sessions = state.tasks.filter(item => all || item.subject === subjectIdValue);
  const task = guided ? sessions.find(item => item.id === activeTask) ?? sessions.find(item => !item.done) ?? sessions[0] : undefined;
  const subject = state.subjects.find(item => item.id === (task?.subject ?? (subjectIdValue === 'all' ? state.tasks.find(item => item.id === activeTask)?.subject : subjectIdValue))) ?? state.subjects[0];
  const topics = subject ? (state.graphs[subject.id] ?? seedGraph(subject)).topics : [];
  const combined = !guided ? combinedTopics(combinedValue, topics) : [];
  const topic = topicValue ? topics.find(item => item.id === topicValue) : topics[0];
  const resource = task ? taskResource(task) : combined.length && subject
    ? combineResources(combined.flatMap(item => { const found = learningResource(subject.id, item.id); return found ? [{ title: item.title, resource: found }] : []; }))
    : subject && topic ? learningResource(subject.id, topic.id) : undefined;
  const title = guided ? task?.title : combined.length ? `${combined.length} topics combined` : topic?.title;
  const progressKey = task?.id ?? (combined.length ? `free:${subject?.id}:${combined.map(item => item.id).join('+')}` : `free:${subject?.id}:${topic?.id}`);
  return <>
    <StudyHead tabs={<SubjectTabs subjects={guided ? [{ id: 'all', name: 'All subjects', colour: 'peach' }, ...state.subjects] : state.subjects} value={all ? 'all' : subject?.id ?? ''} onSelect={id => { setSubject(id); setTopic(''); setCombined(''); }} />}
      switcher={<Segmented options={studyModes} value={mode} onChange={setMode} label="Study mode" />}
      diagnostic={<Link className="text-link" href={`/study?diagnostic=1&subject=${subject?.id ?? ''}`}>Try a sample diagnostic</Link>} />
    <StudyColumns main={title && subject ? <Lesson key={progressKey} progressKey={progressKey} resource={resource} title={title} subject={subject} task={task} requested={!guided ? requested : undefined} />
      : <section className="card stack"><State>{!subject ? 'Add a subject to start studying.' : guided ? 'No study sessions for this subject yet.' : 'No learning materials for this selection. Document processing and AI-generated resources are planned for a later milestone.'}</State></section>}
      aside={<><h2>{guided ? 'Study sessions' : 'Topics'}</h2>{guided ? sessions.length ? sessions.map(item =>
        <TaskCard key={item.id} task={item} subject={state.subjects.find(entry => entry.id === item.subject) ?? subject!}><button className="button small" disabled={task?.id === item.id} onClick={() => setTask(item.id)}>{task?.id === item.id ? 'Session open' : 'Open session'}</button></TaskCard>)
        : <p className="quiet">No sessions planned for {all ? 'any subject' : subject?.name ?? 'this subject'}.</p>
      : <><TopicList empty="No topics yet." items={topics.map(item => ({ id: item.id, title: item.title,
          current: combined.length ? combined.some(entry => entry.id === item.id) : item.id === topic?.id, onSelect: () => { setTopic(item.id); setCombined(''); },
          badge: <MasteryBadge state={item.mastery === null ? 'Unassessed' : stateFor(item.mastery)} mastery={item.mastery} sample={item.mastery !== null} /> }))} />
        <CombineTopics key={`${subject?.id}-${combinedValue}`} topics={topics} selected={combined.map(item => item.id)} onStart={ids => setCombined(ids.join(','))} /></>}</>} />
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
    <SessionHeading colour={subject.colour} subject={subject.name} label={task ? 'Guided session' : 'Free study'} title={title} detail={resource?.objective}
      extra={task && <span className="row quiet"><Clock3 size={15} /> {task.minutes} min</span>} />
    {!resource ? <State>No sample resources for this topic. Document processing and AI-generated resources are planned for a later milestone.</State> : <>
      {task && <SessionOverview completed={completed} total={assigned.length} recommended={recommended && activityLabels[recommended]}
        resume={recommended && progress.started[recommended] && <button className="text-link" onClick={() => { select(recommended); activityPanel.current?.focus(); }}>Resume study <ArrowRight size={15} /></button>}>
        {task.done && completed < assigned.length && <State kind="success">This session was completed in the earlier demo. Activities are available for practice.</State>}</SessionOverview>}
      <ActivityButtons label={task ? 'Assigned activities' : 'Study resources'} items={assigned.map(activity => ({
        key: activity, pressed: current === activity, onSelect: () => select(activity),
        status: activityComplete(progress, activity, resource) ? 'Completed' : progress.started[activity] ? 'In progress' : 'Not started',
      }))} />
      <div ref={activityPanel} className="stack" tabIndex={-1}>
      {current === 'Notes' && <div className="reading notes-body"><h3>Compiled notes</h3><NotesBody body={resource.notes} />{resource.code && <pre className="overflow-x-auto"><code>{resource.code}</code></pre>}{currentComplete ? <State kind="success">Notes reviewed.</State> : <button className="button primary" onClick={() => saveCurrent(previous => ({ ...previous, notesReviewed: true, started: { ...previous.started, Notes: true } }))}><Check size={17} /> Mark as reviewed</button>}</div>}
      {current === 'Flashcards' && <CardReview cards={resource.cards} progress={progress} save={saveCurrent} />}
      {current === 'Quiz' && <StudyQuiz resource={resource} progress={progress} save={saveCurrent} guidedPreset={task ? assignedQuizPreset(task) ?? 'standard' : undefined} />}
      </div>
      {task && currentComplete && <div className="row wrap session-footer">{next ? <button className="button primary" onClick={() => select(next)}>Continue to {next.toLowerCase()} <ArrowRight size={17} /></button> : <button className="button primary" onClick={() => setOpen('Summary')}>View session summary <ArrowRight size={17} /></button>}</div>}
      {task && current === 'Summary' && remaining.length === 0 && <div className="stack session-summary"><h3>Session summary</h3><ul className="list-clean">{assigned.map(activity => <li key={activity}><Check size={17} /> {activityLabels[activity]}</li>)}</ul>{assigned.includes('Flashcards') && <p>{Object.keys(progress.cardRatings).length} flashcards reviewed.</p>}{assigned.includes('Quiz') && result && <p>Quiz result · {result.automatic} automatic, {result.written} self-assessed / {result.maximum} marks{result.pending ? ` · ${result.pending} pending` : ''}.</p>}
      <State kind="success">{task.done ? 'Session complete. Your plan has been updated.' : 'All assigned activities are complete. Finish to update your study plan.'}</State>
      <div className="row wrap">{!task.done && <button className="button primary" onClick={() => update(data => finishSession(data, task.id))}>Finish session <Check size={17} /></button>}<Link className="button" href="/demo">Return to today’s plan <ArrowRight size={17} /></Link></div></div>}
      {task && current !== 'Summary' && !currentComplete && <p className="quiet">Finish session becomes available after all assigned activities are complete.</p>}
    </>}
  </section>;
}

function CardReview({ cards, progress, save }: { cards: Flashcard[]; progress: SessionProgress; save: SaveProgress }) {
  return <FlashcardReview cards={cards} rated={progress.cardRatings} onRate={(card, rating) =>
    save(previous => previous.cardRatings[card] ? previous : { ...previous, started: { ...previous.started, Flashcards: true }, cardRatings: { ...previous.cardRatings, [card]: rating } })} />;
}

