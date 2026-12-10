import { readWorkspace } from '@/lib/personal-data';
import { workspaceDate } from '@/lib/personal-workspace';
import { PersonalCalendar } from '@/components/personal/calendar';
import { WorkspaceUnavailable } from '@/components/personal/workspace';

export default async function Calendar() {
  const data = await readWorkspace();
  if (!data) return <WorkspaceUnavailable />;
  return <>
    <div className="page-head"><h1>Calendar</h1><p>See exam dates across your personal subjects.</p></div>
    <PersonalCalendar subjects={data.subjects} exams={data.exams} today={workspaceDate(data.profile.timezone)} />
  </>;
}
