'use client';
import Link from 'next/link';
import { ArrowRight, CalendarDays, Clock3, Flame, NotebookPen } from 'lucide-react';
import { useDemo } from '@/components/provider';
import { Progress, State, SubjectIcon, TaskCard } from '@/components/ui';
import { MiniCalendar } from '@/components/mini-calendar';
import { dailySummary, demoDay, format, fromKey, profileSample, subjectExams } from '@/lib/demo';

export default function Home() {
  const { state } = useDemo();
  const { today, completed, percent, remaining } = dailySummary(state.tasks, demoDay);
  const next = today.find(task => !task.done);
  const nextSubject = state.subjects.find(subject => subject.id === next?.subject);
  const exams = state.subjects.flatMap(subject => subjectExams(subject).map(exam => ({ ...exam, subject }))).filter(exam => exam.date >= demoDay).sort((a, b) => a.date.localeCompare(b.date));
  return <>
    <div className="page-head home-head"><div className="date-line"><CalendarDays size={16} /> {format(fromKey(demoDay), { weekday: 'long', day: 'numeric', month: 'long' })}</div><h1>Good morning, Maya</h1><div className="home-intro"><p>Here’s what’s on your study plan today.</p><span><Flame size={17} /> {profileSample.currentStreak}-day streak</span></div></div>
    <div className="dashboard home-dashboard"><div className="stack">
      {next && nextSubject && <section className={`study-spotlight tone-${nextSubject.colour}`}>
        <div className="spotlight-copy"><div className="row spotlight-label"><span className="spotlight-dot" /> Up next · {nextSubject.name}</div><h2>{next.title}</h2><p>{next.reason}</p><div className="row wrap spotlight-actions"><Link className="button primary" href={`/study?task=${next.id}`}>Continue studying <ArrowRight size={17} /></Link><span className="row quiet"><Clock3 size={16} /> {next.minutes} min</span></div></div>
        <div className="spotlight-art" aria-hidden="true"><div /><span><NotebookPen size={50} strokeWidth={1.25} /></span></div>
      </section>}
      <section className="stack tasks-section"><div className="row spread"><h2>Today’s tasks</h2><span className="quiet">{today.length} scheduled</span></div>{today.length ? today.map(task => {
        const subject = state.subjects.find(item => item.id === task.subject);
        return subject && <TaskCard key={task.id} task={task} subject={subject}><Link href={`/study?task=${task.id}`} className="text-link">Open in Study <ArrowRight size={15} /></Link></TaskCard>;
      }) : <State>No tasks scheduled for this day.</State>}</section>
    </div><aside className="stack">
      <section className="card daily"><div className="row spread"><div><h2>Daily progress</h2><p>{today.length ? `${completed} of ${today.length} tasks complete` : 'No tasks scheduled'}</p></div><strong className="big-number">{percent}%</strong></div>
        <Progress value={percent} label="Daily study progress" /><div className="daily-bottom"><span><Clock3 size={16} /> {remaining} min remaining</span></div>
      </section>
      <MiniCalendar />
      <section className="card sidebar-card"><div className="row spread"><h2>Upcoming exams</h2><Link href="/calendar" className="text-link" aria-label="View all dates"><ArrowRight size={18} /></Link></div>
      {exams.length ? <ul className="list-clean exams">{exams.map(subject => <li key={subject.id}><SubjectIcon subject={subject.subject} /><span><strong>{subject.id === subject.subject.id ? subject.subject.name : subject.title}</strong><small>{format(fromKey(subject.date), { weekday: 'short', day: 'numeric', month: 'short' })}</small></span></li>)}</ul> : <State>No upcoming exams.</State>}
      <div className="mini-foot">{exams.length ? `Next reminder · ${exams[0].title}` : 'Reminders appear when an exam is scheduled.'}</div></section>
    </aside></div>
  </>;
}
