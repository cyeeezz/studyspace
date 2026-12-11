'use client';

import Link from 'next/link';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { CalendarGrid } from './calendar-grid';
import { Dialog, Segmented, State, TaskCard } from './ui';
import { addDays, dateKey, format, fromKey, type Subject, type Task } from '@/lib/demo';

type SubjectLike = Pick<Subject, 'id' | 'name' | 'colour'>;
export type MoveResult = { error?: string; warning?: string };

// Shared Calendar: Week and Month views, a subject filter and a selected-day agenda. The demo moves tasks in
// browser storage; the personal workspace moves saved plan sessions through a server action.
export function CalendarView({ today, todayLabel, subjects, tasks, exams, capacity, studyHref, onMove, extra, moveTitle, moveNote, movedNotice, statusText }: {
  today: string; todayLabel: string; subjects: SubjectLike[]; tasks: Task[]; exams: { id: string; title: string; date: string; subject: string }[];
  capacity?: (date: string) => number | undefined; studyHref: (task: Task) => string; onMove: (task: Task, date: string) => Promise<MoveResult> | MoveResult;
  extra?: (task: Task) => ReactNode; moveTitle: string; moveNote: (task: Task) => string; movedNotice: string; statusText: (task: Task) => string;
}) {
  const [view, setView] = useState('Week');
  const [date, setDate] = useState(fromKey(today));
  const [day, setDay] = useState(today);
  const [filter, setFilter] = useState('');
  const [moving, setMoving] = useState<Task>();
  const [notice, setNotice] = useState<{ kind: 'success' | 'error' | 'empty'; text: string }>();
  const [saving, setSaving] = useState(false);
  const month = view === 'Month';
  const shown = tasks.filter(task => !filter || task.subject === filter);
  const subjectsShown = subjects.filter(subject => !filter || subject.id === filter);
  const selected = shown.filter(task => task.date === day);
  const examsShown = exams.filter(exam => !filter || exam.subject === filter);
  const dayExams = examsShown.filter(exam => exam.date === day);
  const colour = (id: string) => subjects.find(subject => subject.id === id)?.colour ?? 'blue';
  const available = capacity?.(day);
  const planned = shown.filter(task => task.date === day && task.status !== 'skipped' && task.status !== 'missed').reduce((sum, task) => sum + task.minutes, 0);
  function move(offset: number) {
    const next = month ? new Date(date.getFullYear(), date.getMonth() + offset, 1, 12) : addDays(date, offset * 7);
    setDate(next); setDay(dateKey(next));
  }
  async function reschedule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!moving) return;
    const next = String(new FormData(event.currentTarget).get('date'));
    setSaving(true);
    const result = await onMove(moving, next);
    setSaving(false);
    if (result.error) { setNotice({ kind: 'error', text: result.error }); return; }
    setDate(fromKey(next)); setDay(next); setMoving(undefined);
    setNotice(result.warning ? { kind: 'empty', text: `${movedNotice} ${result.warning}` } : { kind: 'success', text: movedNotice });
  }
  return <>
    <div className="row spread wrap"><Segmented options={['Week', 'Month']} value={view} onChange={setView} label="Calendar view" /><label className="inline-label">Subject<select value={filter} onChange={event => setFilter(event.target.value)}><option value="">All subjects</option>{subjects.map(subject => <option key={subject.id} value={subject.id}>{subject.name}</option>)}</select></label></div>
    <div className="dashboard page-gap"><section className="card calendar-card"><div className="row spread"><h2>{format(date, { month: 'long', year: 'numeric' })}</h2><div className="row compact"><button className="icon-button" onClick={() => move(-1)} aria-label="Previous period"><ChevronLeft size={18} /></button><button className="button small" onClick={() => { setDay(today); setDate(fromKey(today)); }}>{todayLabel}</button><button className="icon-button" onClick={() => move(1)} aria-label="Next period"><ChevronRight size={18} /></button></div></div>
    <CalendarGrid anchor={date} month={month} day={day} events={[
      ...shown.filter(task => task.status !== 'skipped').map(task => ({ ...task, colour: colour(task.subject) })),
      ...examsShown.map(exam => ({ ...exam, colour: colour(exam.subject), exam: true })),
    ]} onSelect={key => { setDay(key); setNotice(undefined); }} /></section>
    <aside className="stack"><h2>{format(fromKey(day), { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
      {available !== undefined && <p className="quiet">{planned} of {available} min planned{planned > available ? ' · over your routine for this day' : ''}</p>}
      {notice && <State kind={notice.kind}>{notice.text}</State>}
      {!selected.length && !dayExams.length && <State>No study tasks or exams.</State>}
      {dayExams.map(exam => <div className={`reading tone-${colour(exam.subject)}`} key={exam.id}>{exam.title}</div>)}
      {selected.map(task => {
        const subject = subjectsShown.find(item => item.id === task.subject);
        const movable = !task.done && task.status !== 'in_progress' && task.status !== 'skipped';
        return subject && <TaskCard key={task.id} task={task} subject={subject as Subject}><p>{statusText(task)}</p><div className="row wrap"><Link className="button small" href={studyHref(task)}>Open study</Link>{movable && <button className="button small" onClick={() => { setNotice(undefined); setMoving(task); }}>Move task</button>}{extra?.(task)}</div></TaskCard>;
      })}</aside></div>
    {moving && <Dialog title={moveTitle} onClose={() => setMoving(undefined)}><form className="stack page-gap" onSubmit={event => void reschedule(event)}><p>{moveNote(moving)}</p><label>New date<input required type="date" name="date" min={moving.status ? today : undefined} defaultValue={moving.date < today && moving.status ? today : moving.date} /></label>{notice?.kind === 'error' && <State kind="error">{notice.text}</State>}<button className="button primary" disabled={saving}>{saving ? 'Saving…' : 'Save new date'}</button></form></Dialog>}
  </>;
}
