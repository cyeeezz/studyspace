import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowRight, Clock3, NotebookPen } from 'lucide-react';
import { Progress, State, SubjectIcon, TaskCard } from './ui';
import { xpRewards } from '@/lib/gamification/rules';
import { dailySummary, format, fromKey, type Colour, type Subject, type Task } from '@/lib/demo';

// Shared Home sections. The demo passes its sample plan; the personal workspace passes its saved plan. Minutes are
// planned estimates, never recorded study time.
type SubjectLike = Pick<Subject, 'id' | 'name' | 'colour'>;

export function StudySpotlight({ task, subject, href }: { task: Task; subject: SubjectLike; href: string }) {
  return <section className={`study-spotlight tone-${subject.colour}`}>
    <div className="spotlight-copy"><div className="row spotlight-label"><span className="spotlight-dot" /> {task.status === 'in_progress' ? 'Continue' : 'Up next'} · {subject.name}</div><h2>{task.title}</h2><p>{task.reason}</p><div className="row wrap spotlight-actions"><Link className="button primary" href={href}>Continue studying <ArrowRight size={17} /></Link><span className="row quiet"><Clock3 size={16} /> {task.minutes} min</span></div></div>
    <div className="spotlight-art" aria-hidden="true"><div /><span><NotebookPen size={50} strokeWidth={1.25} /></span></div>
  </section>;
}

export function TodayTasks({ tasks, subjects, actions, note, empty = 'No tasks scheduled for this day.' }: {
  tasks: Task[]; subjects: SubjectLike[]; actions: (task: Task) => ReactNode; note?: ReactNode; empty?: ReactNode;
}) {
  return <section className="stack tasks-section"><div className="row spread"><h2>Today’s tasks</h2><span className="quiet">{tasks.length} scheduled</span></div>{note}{tasks.length ? tasks.map(task => {
    const subject = subjects.find(item => item.id === task.subject);
    return subject && <TaskCard key={task.id} task={task} subject={subject as Subject}>{actions(task)}</TaskCard>;
  }) : typeof empty === 'string' ? <State>{empty}</State> : empty}</section>;
}

export function DailyProgress({ tasks, day, capacity, skipped = 0 }: { tasks: Task[]; day: string; capacity?: number; skipped?: number }) {
  const { today, completed, percent, remaining } = dailySummary(tasks, day);
  const planned = today.reduce((sum, task) => sum + task.minutes, 0);
  return <section className="card daily"><div className="row spread"><div><h2>Daily progress</h2><p>{today.length ? `${completed} of ${today.length} tasks complete` : 'No tasks scheduled'}</p></div><strong className="big-number">{percent}%</strong></div>
    <Progress value={percent} label="Daily study progress" /><div className="daily-bottom"><span><Clock3 size={16} /> {remaining} min remaining</span>
      {capacity !== undefined && <span className="quiet">{planned} of {capacity} min planned</span>}</div>
    {today.length > 0 && <p className="quiet daily-bonus">{skipped ? 'A skipped session means no plan bonus today' : completed === today.length ? `Today’s plan complete · +${xpRewards.plan} XP bonus` : `Complete today’s plan for a +${xpRewards.plan} XP bonus`}</p>}
  </section>;
}

export function UpcomingExams({ exams, calendarHref }: { exams: { id: string; title: string; date: string; subject: SubjectLike }[]; calendarHref: string }) {
  return <section className="card sidebar-card"><div className="row spread"><h2>Upcoming exams</h2><Link href={calendarHref} className="text-link" aria-label="View all dates"><ArrowRight size={18} /></Link></div>
    {exams.length ? <ul className="list-clean exams">{exams.map(exam => <li key={exam.id}><SubjectIcon subject={exam.subject} /><span><strong>{exam.title}</strong><small>{format(fromKey(exam.date), { weekday: 'short', day: 'numeric', month: 'short' })}</small></span></li>)}</ul> : <State>No upcoming exams.</State>}
    <div className="mini-foot">{exams.length ? `Next reminder · ${exams[0].title}` : 'Reminders appear when an exam is scheduled.'}</div></section>;
}

export type { Colour };
