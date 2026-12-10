'use client';

import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { addDays, dateKey, format, fromKey } from '@/lib/demo';
import type { Exam, PersonalSubject } from '@/lib/personal-workspace';
import { CalendarGrid } from '@/components/calendar-grid';
import { Segmented, State } from '@/components/ui';

export function PersonalCalendar({ subjects, exams, today }: { subjects: PersonalSubject[]; exams: Exam[]; today: string }) {
  const [view, setView] = useState('Week');
  const [date, setDate] = useState(today);
  const [selected, setSelected] = useState(today);
  const [filter, setFilter] = useState('');
  const month = view === 'Month';
  const anchor = fromKey(date);
  const filtered = exams.filter(exam => !filter || filter === exam.subject_id);
  const subject = (id: string) => subjects.find(item => item.id === id);
  const selectedExams = filtered.filter(exam => exam.exam_date === selected);
  function navigate(offset: number) {
    const next = dateKey(month ? new Date(anchor.getFullYear(), anchor.getMonth() + offset, 1, 12) : addDays(anchor, offset * 7));
    setDate(next);
    setSelected(next);
  }
  return <>
    <div className="row spread wrap"><Segmented options={['Week', 'Month']} value={view} onChange={setView} label="Calendar view" />
      <label className="inline-label">Subject<select value={filter} onChange={event => setFilter(event.target.value)}><option value="">All subjects</option>{subjects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label></div>
    <div className="dashboard page-gap">
      <section className="card calendar-card"><div className="row spread"><h2>{format(anchor, { month: 'long', year: 'numeric' })}</h2>
        <div className="row compact"><button className="icon-button" aria-label="Previous period" onClick={() => navigate(-1)}><ChevronLeft size={18} /></button>
          <button className="button small" onClick={() => { setDate(today); setSelected(today); }}>Today</button>
          <button className="icon-button" aria-label="Next period" onClick={() => navigate(1)}><ChevronRight size={18} /></button></div></div>
        <CalendarGrid anchor={anchor} month={month} day={selected} events={filtered.map(exam => ({
          id: exam.id, title: exam.title, date: exam.exam_date, colour: subject(exam.subject_id)?.colour ?? 'blue', exam: true,
        }))} onSelect={setSelected} />
      </section>
      <aside className="stack"><h2>{format(fromKey(selected), { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
        {!selectedExams.length && <State>No exams on this day.</State>}
        {selectedExams.map(exam => <div className={`reading tone-${subject(exam.subject_id)?.colour ?? 'blue'}`} key={exam.id}><strong>{exam.title}</strong><p>Exam · {subject(exam.subject_id)?.name}</p></div>)}
        <p>No study sessions are scheduled.</p>
      </aside>
    </div>
  </>;
}
