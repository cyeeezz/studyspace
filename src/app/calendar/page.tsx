'use client';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { useDemo } from '@/components/provider';
import { Dialog, Segmented, State, TaskCard } from '@/components/ui';
import { addDays, calendarDays, dateKey, demoDay, format, fromKey, type Task } from '@/lib/demo';

export default function Calendar() {
  const { state, update } = useDemo();
  const [view, setView] = useState('Week');
  const [date, setDate] = useState(fromKey(demoDay));
  const [day, setDay] = useState(demoDay);
  const [filter, setFilter] = useState('');
  const [moving, setMoving] = useState<Task>();
  const [notice, setNotice] = useState('');
  const month = view === 'Month';
  const days = calendarDays(date, month);
  const tasks = state.tasks.filter(task => !filter || task.subject === filter);
  const subjects = state.subjects.filter(subject => !filter || subject.id === filter);
  const selected = tasks.filter(task => task.date === day);
  const exams = subjects.filter(subject => subject.exam === day);
  function move(offset: number) {
    const next = month ? new Date(date.getFullYear(), date.getMonth() + offset, 1, 12) : addDays(date, offset * 7);
    setDate(next); setDay(dateKey(next));
  }
  function reschedule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!moving) return;
    const next = String(new FormData(event.currentTarget).get('date'));
    update(data => ({ ...data, tasks: data.tasks.map(task => task.id === moving.id ? { ...task, date: next } : task) }));
    setDate(fromKey(next)); setDay(next); setMoving(undefined); setNotice('Demo task moved.');
  }
  return <>
    <div className="page-head"><h1>Calendar</h1><p>See your study sessions and exam dates together.</p></div>
    <div className="row spread wrap"><Segmented options={['Week', 'Month']} value={view} onChange={setView} label="Calendar view" /><label className="inline-label">Subject<select value={filter} onChange={event => setFilter(event.target.value)}><option value="">All subjects</option>{state.subjects.map(subject => <option key={subject.id} value={subject.id}>{subject.name}</option>)}</select></label></div>
    <div className="dashboard page-gap"><section className="card calendar-card"><div className="row spread"><h2>{format(date, { month: 'long', year: 'numeric' })}</h2><div className="row compact"><button className="icon-button" onClick={() => move(-1)} aria-label="Previous period"><ChevronLeft size={18} /></button><button className="button small" onClick={() => { setDay(demoDay); setDate(fromKey(demoDay)); }}>Demo today</button><button className="icon-button" onClick={() => move(1)} aria-label="Next period"><ChevronRight size={18} /></button></div></div>
    <div className={`calendar-grid ${month ? 'month-view' : 'week-view'}`}>{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(label => <span className="weekday" key={label}>{label}</span>)}{days.map(value => {
      const key = dateKey(value);
      const events = tasks.filter(task => task.date === key);
      const dayExams = subjects.filter(subject => subject.exam === key);
      return <button className="calendar-day" key={key} aria-pressed={day === key} aria-label={`${format(value, { dateStyle: 'full' })}, ${events.length} study tasks, ${dayExams.length} exams`} onClick={() => { setDay(key); setNotice(''); }}><strong>{value.getDate()}</strong>{events.map(task => <span className={`event tone-${subjects.find(subject => subject.id === task.subject)?.colour ?? 'blue'}`} key={task.id}>{task.title}</span>)}{dayExams.map(subject => <span className={`event exam tone-${subject.colour}`} key={subject.id}>{subject.name} exam</span>)}</button>;
    })}</div></section>
    <aside className="stack"><h2>{format(fromKey(day), { weekday: 'long', day: 'numeric', month: 'long' })}</h2>{notice && <State kind="success">{notice}</State>}{!selected.length && !exams.length && <State>No study tasks or exams.</State>}{exams.map(subject => <div className={`reading tone-${subject.colour}`} key={subject.id}>{subject.name} exam</div>)}{selected.map(task => {
      const subject = subjects.find(subject => subject.id === task.subject);
      return subject && <TaskCard key={task.id} task={task} subject={subject}><p>{task.done ? 'Completed' : task.date < demoDay ? 'Overdue' : 'Pending'}</p><div className="row wrap"><Link className="button small" href={`/study?task=${task.id}`}>Open study</Link>{!task.done && <button className="button small" onClick={() => setMoving(task)}>Move task</button>}</div></TaskCard>;
    })}</aside></div>
    {moving && <Dialog title="Move demo task" onClose={() => setMoving(undefined)}><form className="stack page-gap" onSubmit={reschedule}><p>Choose a new date for {moving.title}. Availability checks are planned for a later milestone.</p><label>New date<input required type="date" name="date" defaultValue={moving.date} /></label><button className="button primary">Save new date</button></form></Dialog>}
  </>;
}
