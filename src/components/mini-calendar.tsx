'use client';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { useDemo } from './provider';
import { calendarDays, dateKey, demoDay, format, fromKey, subjectExams } from '@/lib/demo';

export function MiniCalendar() {
  const { state } = useDemo();
  const [date, setDate] = useState(fromKey(demoDay));
  const [selected, setSelected] = useState(demoDay);
  function move(offset: number) { setDate(new Date(date.getFullYear(), date.getMonth() + offset, 1)); }
  const days = state.tasks.filter(task => task.date === selected);
  return <section className="card sidebar-card"><div className="row spread"><h2>{format(date, { month: 'long', year: 'numeric' })}</h2><div className="row compact"><button className="icon-button" onClick={() => move(-1)} aria-label="Previous month"><ChevronLeft size={17} /></button><button className="icon-button" onClick={() => move(1)} aria-label="Next month"><ChevronRight size={17} /></button></div></div>
    <div className="mini-grid">{['M','T','W','T','F','S','S'].map((day, i) => <span key={i} className="weekday">{day}</span>)}{calendarDays(date, true).map(day => {
      const key = dateKey(day);
      const subjects = state.subjects.filter(subject => subjectExams(subject).some(exam => exam.date === key) || state.tasks.some(task => task.subject === subject.id && task.date === key));
      return <button key={key} className={day.getMonth() === date.getMonth() ? '' : 'outside'} aria-label={format(day, { dateStyle: 'full' })} aria-pressed={key === selected} onClick={() => setSelected(key)}>{day.getDate()}<span className="dots">{subjects.map(subject => <span key={subject.id} className={`dot tone-${subject.colour}`} />)}</span></button>;
    })}</div><div className="mini-foot">{format(fromKey(selected), { day: 'numeric', month: 'short' })} · {days.length ? `${days.length} study ${days.length === 1 ? 'task' : 'tasks'}` : 'No study tasks'}{state.subjects.some(subject => subjectExams(subject).some(exam => exam.date === selected)) ? ' · Exam' : ''}</div>
  </section>;
}
