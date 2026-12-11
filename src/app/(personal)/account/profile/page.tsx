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
import { MasteryTrend, type TrendRow } from '@/components/mastery-trend';
import { ProgressSummary } from '@/components/progress-summary';
import { readGamification } from '@/lib/gamification/server';

const kindLabel = { Notes: 'Notes reviewed', Flashcards: 'Flashcard session', Quiz: 'Quiz submitted', Diagnostic: 'Diagnostic submitted' } as const;

export default async function PersonalProfile() {
  const [data, { client, user }, mastery] = await Promise.all([readWorkspace(), personalIdentity(), readPersonalMastery()]);
  if (!data) return <WorkspaceUnavailable />;
  const timezone = data.profile.timezone;
  // The whole history: XP and streaks are lifetime figures; the heatmap shows its own range from the same events.
  const activity = await readLearningActivity(client, user.id, new Date(), true);
  const progress = activity && await readGamification(client, user.id, { timezone, weekdayMinutes: data.hasPreferences ? data.preferences.weekday_minutes : undefined }, activity.events);
  const today = workspaceDate(timezone);
  const events = activity?.events ?? [];
  const monthAgo = new Date(new Date(`${today}T12:00:00Z`).getTime() - 29 * 86_400_000).toISOString().slice(0, 10);
  const recentCount = events.filter(event => localDay(event.at, timezone) >= monthAgo).length;
  const active = new Set(data.subjects.map(subject => subject.id));
  const topics = Object.values(mastery?.topics ?? {}).filter(topic => active.has(topic.subjectId));
  const assessed = topics.filter(topic => topic.mastery !== null).length;
  const name = (event: ActivityEvent) => (event.topicId && data.topics.find(topic => topic.id === event.topicId)?.title) || data.subjects.find(subject => subject.id === event.subjectId)?.name || 'Removed subject';
  const day = (iso: string) => new Date(`${localDay(iso, timezone)}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  // Weekly replays of the mastery engine over the active subjects' marked answers; null weeks have no evidence yet.
  const trendRows: TrendRow[] = (mastery?.trend ?? []).map(point => {
    const row: TrendRow = { label: day(point.at), overall: null };
    let total = 0, assessedTopics = 0;
    for (const subject of data.subjects) {
      const entry = point.subjects[subject.id];
      row[subject.id] = entry?.mastery ?? null;
      total += entry?.total ?? 0; assessedTopics += entry?.assessed ?? 0;
    }
    row.overall = assessedTopics ? Math.round(total / assessedTopics) : null;
    return row;
  });
  const answers = mastery?.evidence.answers ?? 0, quizzes = mastery?.evidence.assessments ?? 0;
  const trendCaption = `Weekly estimate · ${answers} marked ${answers === 1 ? 'answer' : 'answers'} from ${quizzes} ${quizzes === 1 ? 'assessment' : 'assessments'} · ${assessed} of ${topics.length} topics assessed`;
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
      {progress && <ProgressSummary stats={progress} />}
      {activity ? <ActivityHeatmap end={today} byDate={activityByDate(events, timezone)} caption="Completed learning activities"
        emptyMessage={events.length ? undefined : 'No completed learning activities yet. Finished notes, flashcard sessions, quizzes and diagnostics will appear here.'} />
        : <section className="card stack"><h2>Study activity</h2><State kind="error">Your study activity could not be loaded. Refresh the page to try again.</State></section>}
      <section className="card stack"><h2>Estimated mastery</h2>
        {!data.subjects.length ? <State>No subjects yet. Add a subject to start building your estimated mastery.</State>
          : trendRows.some(row => row.overall !== null) ? <MasteryTrend rows={trendRows} caption={trendCaption}
            subjects={data.subjects.map(subject => ({ id: subject.id, name: subject.name, colour: subject.colour, summary: mastery?.subjects[subject.id] }))} />
          : <State>No marked quiz or diagnostic answers yet. Take one and your estimated mastery will appear here.</State>}
        <MasterySummary subjects={[]} topics={topics} topicHref={(subject, topic) => `/account/study?mode=free&subject=${subject}&topic=${topic}&activity=quiz`} />
        <p className="quiet">Estimates come from marked quiz and diagnostic answers only. Notes and flashcards count as activity, not mastery.</p>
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
