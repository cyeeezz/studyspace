'use client';
import Link from 'next/link';
import { ArrowRight, CalendarDays, Flame } from 'lucide-react';
import { useDemo } from '@/components/provider';
import { MiniCalendar } from '@/components/mini-calendar';
import { DailyProgress, StudySpotlight, TodayTasks, UpcomingExams } from '@/components/home-view';
import { dailySummary, demoDay, format, fromKey, profileSample, subjectExams } from '@/lib/demo';

export default function Home() {
  const { state } = useDemo();
  const { today } = dailySummary(state.tasks, demoDay);
  const next = today.find(task => !task.done);
  const nextSubject = state.subjects.find(subject => subject.id === next?.subject);
  const exams = state.subjects.flatMap(subject => subjectExams(subject).map(exam => ({ ...exam, subject }))).filter(exam => exam.date >= demoDay).sort((a, b) => a.date.localeCompare(b.date));
  return <>
    <div className="page-head home-head"><div className="date-line"><CalendarDays size={16} /> {format(fromKey(demoDay), { weekday: 'long', day: 'numeric', month: 'long' })}</div><h1>Good morning, Maya</h1><div className="home-intro"><p>Here’s what’s on your study plan today.</p><span><Flame size={17} /> {profileSample.currentStreak}-day streak</span></div></div>
    <div className="dashboard home-dashboard"><div className="stack">
      {next && nextSubject && <StudySpotlight task={next} subject={nextSubject} href={`/study?task=${next.id}`} />}
      <TodayTasks tasks={today} subjects={state.subjects} actions={task => <Link href={`/study?task=${task.id}`} className="text-link">Open in Study <ArrowRight size={15} /></Link>} />
    </div><aside className="stack">
      <DailyProgress tasks={state.tasks} day={demoDay} />
      <MiniCalendar today={demoDay} subjects={state.subjects} tasks={state.tasks} exams={state.subjects.flatMap(subject => subjectExams(subject).map(exam => ({ subject: subject.id, date: exam.date })))} />
      <UpcomingExams calendarHref="/calendar" exams={exams.map(exam => ({ id: exam.id, date: exam.date, subject: exam.subject, title: exam.id === exam.subject.id ? exam.subject.name : exam.title }))} />
    </aside></div>
  </>;
}
