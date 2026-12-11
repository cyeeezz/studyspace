import { readPersonalPlan, readWorkspace } from '@/lib/personal-data';
import { PersonalPlanCalendar } from '@/components/personal/calendar';
import { WorkspaceUnavailable } from '@/components/personal/workspace';
import { sessionTask } from '@/lib/planner/view';
import { PlanNotes } from '@/components/personal/plan-controls';

// The demo Calendar layout, showing the student's saved plan: the same sessions as Home and Guided Study.
export default async function Calendar() {
  const [data, plan] = await Promise.all([readWorkspace(), readPersonalPlan()]);
  if (!data || !plan) return <WorkspaceUnavailable />;
  const title = (id: string) => data.topics.find(topic => topic.id === id)?.title ?? 'Removed topic';
  return <>
    <div className="page-head"><h1>Calendar</h1><p>See your study sessions and exam dates together.</p></div>
    {plan.available && <PlanNotes change={null} warnings={plan.warnings} />}
    <PersonalPlanCalendar today={plan.today} subjects={data.subjects} weekdayMinutes={data.preferences.weekday_minutes}
      tasks={plan.sessions.map(session => sessionTask(session, title(session.topicId)))} exams={data.exams.map(exam => ({ id: exam.id, title: exam.title, date: exam.exam_date, subject: exam.subject_id }))} />
  </>;
}
