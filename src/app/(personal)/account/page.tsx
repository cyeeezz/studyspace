import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowRight, CalendarDays } from 'lucide-react';
import { State } from '@/components/ui';
import { WorkspaceUnavailable } from '@/components/personal/workspace';
import { readPersonalPlan, readWorkspace } from '@/lib/personal-data';
import { MiniCalendar } from '@/components/mini-calendar';
import { DailyProgress, StudySpotlight, TodayTasks, UpcomingExams } from '@/components/home-view';
import { PlanNotes, RefreshPlan, SkipSession } from '@/components/personal/plan-controls';
import { nextSession } from '@/lib/planner/engine';
import { planReadiness, sessionHref, sessionTask } from '@/lib/planner/view';
import { format, fromKey } from '@/lib/demo';

// Same layout as the demo Home, from the student's saved study plan (the same plan Calendar and Study use).
export default async function PersonalHome({ searchParams }: { searchParams: Promise<{ notice?: string; setup?: string }> }) {
  const [data, { notice, setup }, plan] = await Promise.all([readWorkspace(), searchParams, readPersonalPlan()]);
  // A brand-new account (setup unfinished, no subjects yet) starts in setup, which resumes at the student's step.
  // Existing users are never sent back; "Leave setup" returns here with setup=later.
  if (data && data.profile.onboarding_step < 8 && !data.subjects.length && setup !== 'later') redirect('/account/onboarding');
  if (!data) return <><div className="page-head"><h1>Personal workspace</h1></div><WorkspaceUnavailable showTitle={false} /></>;
  const today = plan?.today ?? new Date().toISOString().slice(0, 10);
  const title = (id: string) => data.topics.find(topic => topic.id === id)?.title ?? 'Removed topic';
  const tasks = (plan?.sessions ?? []).map(session => sessionTask(session, title(session.topicId)));
  const todays = tasks.filter(task => task.date === today);
  const next = plan && nextSession(plan.sessions, today);
  const nextTask = next && tasks.find(task => task.id === next.id);
  const nextSubject = next && data.subjects.find(subject => subject.id === next.subjectId);
  const exams = data.exams.filter(exam => exam.exam_date >= today).map(exam => ({ id: exam.id, title: exam.title, date: exam.exam_date, subject: data.subjects.find(subject => subject.id === exam.subject_id)! })).filter(exam => exam.subject);
  const capacity = plan?.days.find(day => day.date === today)?.available;
  const missing = planReadiness(plan?.readiness, data.subjects[0]?.id);
  const empty = !data.subjects.length ? <State>Your workspace is empty. <Link className="text-link" href="/account/subjects">Create a subject</Link> to get a study plan.</State>
    : !plan?.available ? <State>Your study plan will appear here once planning is available.</State>
    : next ? <State>Nothing is planned for today. Your next session is on {format(fromKey(next.date), { weekday: 'long', day: 'numeric', month: 'long' })}. <Link className="text-link" href="/account/study?mode=free">Free study</Link> is always available.</State>
    : missing ? <State>{missing.text} <Link className="text-link" href={missing.href}>{missing.label}</Link></State>
    : <State>Everything is up to date: nothing needs scheduling this week. <Link className="text-link" href="/account/study?mode=free">Free study</Link> is always available.</State>;
  return <>
    <div className="page-head home-head"><div className="date-line"><CalendarDays size={16} /> {format(fromKey(today), { weekday: 'long', day: 'numeric', month: 'long' })}</div>
      <h1>{data.profile.display_name ? `Hello, ${data.profile.display_name}` : 'Personal workspace'}</h1><div className="home-intro"><p>Here’s what’s on your study plan today.</p></div></div>
    <div className="dashboard home-dashboard"><div className="stack">
      {nextTask && nextSubject && <StudySpotlight task={nextTask} subject={nextSubject} href={sessionHref(next!)} />}
      <TodayTasks tasks={todays} subjects={data.subjects} empty={empty}
        note={plan?.available && data.subjects.length > 0 && <div className="row spread wrap"><PlanNotes change={plan.change} warnings={plan.warnings} /><RefreshPlan /></div>}
        actions={task => <div className="row wrap"><Link href={sessionHref({ id: task.id, subjectId: task.subject })} className="text-link">Open in Study <ArrowRight size={15} /></Link>
          {(task.status === 'planned') && <SkipSession id={task.id} />}</div>} />
      {data.profile.onboarding_step < 8 && <Link className="button primary" href="/account/onboarding">Personal setup</Link>}
    </div><aside className="stack">
      <DailyProgress tasks={tasks.filter(task => task.status !== 'skipped')} day={today} capacity={capacity} skipped={tasks.filter(task => task.date === today && task.status === 'skipped').length} />
      <MiniCalendar today={today} subjects={data.subjects} tasks={tasks} exams={data.exams.map(exam => ({ subject: exam.subject_id, date: exam.exam_date }))} />
      <UpcomingExams calendarHref="/account/calendar" exams={exams} />
    </aside></div>
    {notice === 'logout' && <p role="alert">We couldn’t sign you out. Please try again from Profile.</p>}
  </>;
}
