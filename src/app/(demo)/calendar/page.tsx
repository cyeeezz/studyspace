'use client';
import { useDemo } from '@/components/provider';
import { CalendarView } from '@/components/calendar-view';
import { demoDay, subjectExams } from '@/lib/demo';

export default function Calendar() {
  const { state, update } = useDemo();
  return <>
    <div className="page-head"><h1>Calendar</h1><p>See your study sessions and exam dates together.</p></div>
    <CalendarView today={demoDay} todayLabel="Demo today" subjects={state.subjects} tasks={state.tasks}
      exams={state.subjects.flatMap(subject => subjectExams(subject).map(exam => ({ ...exam, subject: subject.id })))}
      studyHref={task => `/study?task=${task.id}`} moveTitle="Move demo task" movedNotice="Demo task moved."
      moveNote={task => `Choose a new date for ${task.title}. The plan keeps it there and adapts the rest of your week around it.`}
      statusText={task => task.done ? 'Completed' : task.date < demoDay ? 'Overdue' : 'Pending'}
      onMove={(task, date) => { update(data => ({ ...data, tasks: data.tasks.map(item => item.id === task.id ? { ...item, date, pinned: true } : item) })); return {}; }} />
  </>;
}
