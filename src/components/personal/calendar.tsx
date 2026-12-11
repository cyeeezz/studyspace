'use client';

import { useRouter } from 'next/navigation';
import { CalendarView } from '@/components/calendar-view';
import { movePlannedSession } from '@/app/personal/actions';
import { SkipSession } from './plan-controls';
import type { Task } from '@/lib/demo';
import type { PersonalSubject } from '@/lib/personal-workspace';
import { sessionHref, taskStatusText } from '@/lib/planner/view';

// Personal Calendar: the shared calendar over the saved plan. Daily capacity comes from the study routine.
export function PersonalPlanCalendar({ today, subjects, tasks, exams, weekdayMinutes }: {
  today: string; subjects: PersonalSubject[]; tasks: Task[]; exams: { id: string; title: string; date: string; subject: string }[]; weekdayMinutes: number[];
}) {
  const router = useRouter();
  return <CalendarView today={today} todayLabel="Today" subjects={subjects} tasks={tasks} exams={exams}
    capacity={date => weekdayMinutes[(new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7]}
    studyHref={task => sessionHref({ id: task.id, subjectId: task.subject })} moveTitle="Move session" movedNotice="Session moved. Your plan keeps it on this day."
    moveNote={task => `Choose a new date for ${task.title}. A moved session stays where you put it, and the rest of your plan adjusts around it.`}
    statusText={taskStatusText}
    extra={task => task.status === 'planned' ? <SkipSession id={task.id} /> : null}
    onMove={async (task, date) => { const result = await movePlannedSession(task.id, date); if (!result.error) router.refresh(); return result; }} />;
}
