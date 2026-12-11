import { CalendarCheck, Layers, ListChecks, Target } from 'lucide-react';
import { signOut } from '@/app/auth/actions';
import { personalIdentity, readPersonalMastery, readWorkspace } from '@/lib/personal-data';
import { MasterySummary } from '@/components/mastery-view';
import { ProfileFields } from '@/components/personal/fields';
import { StudyRoutine } from '@/components/personal/routine';
import { WorkspaceUnavailable } from '@/components/personal/workspace';
import { PreferenceSummary, ProfileIdentity } from '@/components/preference-summary';
import { ActivityHeatmap } from '@/components/activity-heatmap';
import { MetricGrid } from '@/components/metric-grid';
import { setupHref } from '@/lib/study-routine';
import { workspaceDate } from '@/lib/personal-workspace';
import { readLearningActivity } from '@/lib/activity/server';
import { activityByDate, localDay, type ActivityEvent } from '@/lib/activity/events';
import { State } from '@/components/ui';

const kindLabel = { Notes: 'Notes reviewed', Flashcards: 'Flashcard session', Quiz: 'Quiz submitted', Diagnostic: 'Diagnostic submitted' } as const;

export default async function PersonalProfile() {
  const [data, { client, user }, mastery] = await Promise.all([readWorkspace(), personalIdentity(), readPersonalMastery()]);
  if (!data) return <WorkspaceUnavailable />;
  const timezone = data.profile.timezone;
  const activity = await readLearningActivity(client, user.id);
  const today = workspaceDate(timezone);
  const events = activity?.events ?? [];
  const monthAgo = new Date(new Date(`${today}T12:00:00Z`).getTime() - 29 * 86_400_000).toISOString().slice(0, 10);
  const recentCount = events.filter(event => localDay(event.at, timezone) >= monthAgo).length;
  const active = new Set(data.subjects.map(subject => subject.id));
  const topics = Object.values(mastery?.topics ?? {}).filter(topic => active.has(topic.subjectId));
  const assessed = topics.filter(topic => topic.mastery !== null).length;
  const name = (event: ActivityEvent) => (event.topicId && data.topics.find(topic => topic.id === event.topicId)?.title) || data.subjects.find(subject => subject.id === event.subjectId)?.name || 'Removed subject';
  const day = (iso: string) => new Date(`${localDay(iso, timezone)}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return <>
    <div className="page-head"><h1>Profile</h1><p>Review your study activity and preferences.</p></div>
    <ProfileIdentity name={data.profile.display_name || 'Personal account'} caption={user.email ?? 'Signed in'} />
    {/* Activity counts show what was completed; mastery and coverage come from marked assessment answers only. */}
    <MetricGrid metrics={[
      { label: 'Activities · last 30 days', value: activity ? recentCount : '—', Icon: CalendarCheck, colour: 'peach' },
      { label: 'Topics assessed', value: `${assessed} of ${data.topics.length}`, Icon: Target, colour: 'blue' },
      { label: 'Assessments completed', value: activity?.assessments ?? '—', Icon: ListChecks, colour: 'mint' },
      { label: 'Flashcard ratings', value: activity?.cardReviews ?? '—', Icon: Layers, colour: 'pink' },
    ]} />
    <div className="dashboard page-gap"><div className="stack">
      {activity ? <ActivityHeatmap end={today} byDate={activityByDate(events, timezone)} caption="Completed learning activities"
        emptyMessage={events.length ? undefined : 'No completed learning activities yet. Finished notes, flashcard sessions, quizzes and diagnostics will appear here.'} />
        : <section className="card stack"><h2>Study activity</h2><State kind="error">Your study activity could not be loaded. Refresh the page to try again.</State></section>}
      <section className="card stack"><h2>Estimated mastery</h2><p className="quiet">From marked quiz and diagnostic answers. Notes and flashcards count as activity, not mastery.</p>
        {data.subjects.length ? <MasterySummary subjects={data.subjects.map(subject => ({ id: subject.id, name: subject.name, summary: mastery?.subjects[subject.id] }))} topics={topics}
          topicHref={(subject, topic) => `/account/study?mode=free&subject=${subject}&topic=${topic}&activity=quiz`} /> : <State>No subjects yet.</State>}
        {events.length > 0 && <details className="progress-details"><summary>Recent activity</summary>
          <ul className="list-clean recent-activity">{events.slice(0, 6).map(event => <li key={event.id}><span>{kindLabel[event.kind]} · {name(event)}</span><span className="quiet">{day(event.at)}</span></li>)}</ul></details>}
      </section>
    </div>
    <aside className="stack">
      <PreferenceSummary routine={data.hasPreferences ? data.preferences : null} appearance={data.profile.appearance.replace(/^./, value => value.toUpperCase())}
        timezone={data.profile.timezone} setup={setupHref(1, true)} routineEditor={<StudyRoutine preferences={data.preferences} saved={data.hasPreferences} />}
        accountEditor={<ProfileFields profile={data.profile} />} />
      <form action={signOut}><button className="button">Sign out</button></form>
    </aside></div>
  </>;
}
