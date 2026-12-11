'use client';
import { Clock3, Layers, ListChecks } from 'lucide-react';
import { useState } from 'react';
import { MasteryTrend } from '@/components/mastery-trend';
import { MasterySummary } from '@/components/mastery-view';
import { demoMastery } from '@/lib/demo-mastery';
import { useDemo } from '@/components/provider';
import { Dialog, Segmented } from '@/components/ui';
import { demoDay, initial, profileSample } from '@/lib/demo';
import { demoActivityByDate } from '@/lib/activity-calendar';
import { DemoRoutine } from '@/components/demo-routine';
import { PreferenceSummary, ProfileIdentity } from '@/components/preference-summary';
import { demoRoutine } from '@/lib/demo-routine';
import { ActivityHeatmap } from '@/components/activity-heatmap';
import { MetricGrid, type Metric } from '@/components/metric-grid';
import { ProgressSummary } from '@/components/progress-summary';
import { demoGamification } from '@/lib/gamification/demo';

export default function Profile() {
  const { state, update } = useDemo();
  const [resetting, setResetting] = useState(false);
  const sample = demoMastery(state);
  const metrics: Metric[] = [
    { label: 'Study time', value: profileSample.studyTime, Icon: Clock3, colour: 'blue' },
    { label: 'Quizzes completed', value: state.quizzes, Icon: ListChecks, colour: 'mint' }, { label: 'Flashcard reviews', value: state.reviews, Icon: Layers, colour: 'pink' },
    { label: 'Demo sessions finished', value: Object.values(state.progress).filter(progress => progress.finished).length, Icon: ListChecks, colour: 'mint' },
  ];
  return <>
    <div className="page-head"><h1>Profile</h1><p>Review sample activity and set your demo preferences.</p></div>
    <ProfileIdentity name={state.setup?.name || profileSample.name} caption="Demo student · Sample statistics" />
    <MetricGrid metrics={metrics} />
    <div className="dashboard page-gap"><div className="stack"><ProgressSummary stats={demoGamification(state)} /><ActivityHeatmap end={demoDay} byDate={demoActivityByDate(state)} />
    <section className="card stack"><h2>Estimated mastery</h2>
      <MasteryTrend rows={sample.rows} caption={sample.caption} subjects={sample.subjects.map(({ id, name, colour, summary }) => ({ id, name, colour, summary }))} />
      <MasterySummary subjects={[]} topics={sample.topics} topicHref={(subject, topic) => `/study?subject=${subject}&topic=${topic}&activity=quiz`} />
      <p className="quiet">Sample estimates from illustrative quiz and diagnostic answers. Notes and flashcards count as activity, not mastery.</p>
    </section></div>
    <aside className="stack">
      <PreferenceSummary routine={demoRoutine(state)} appearance={state.dark ? 'Dark' : 'Light'} timezone={state.setup?.timezone ?? 'UTC'} setup="/onboarding"
        routineEditor={<DemoRoutine />} accountEditor={<Segmented options={['Light', 'Dark']} value={state.dark ? 'Dark' : 'Light'} onChange={value => update(data => ({ ...data, dark: value === 'Dark' }))} label="Colour theme" />} />
      <button className="button" onClick={() => setResetting(true)}>Reset demo changes</button>
    </aside></div>
    {resetting && <Dialog title="Reset demo changes?" onClose={() => setResetting(false)}><div className="stack page-gap"><p>This restores the sample subjects, activities and preferences in this browser.</p><button className="button primary" onClick={() => { update(() => initial); setResetting(false); }}>Reset demo</button></div></Dialog>}
  </>;
}
