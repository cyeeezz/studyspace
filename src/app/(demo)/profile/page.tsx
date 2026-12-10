'use client';
import { Clock3, Flame, Layers, ListChecks, Zap } from 'lucide-react';
import { useState } from 'react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useDemo } from '@/components/provider';
import { Dialog, Segmented } from '@/components/ui';
import { demoDay, initial, profileSample } from '@/lib/demo';
import { demoActivityByDate } from '@/lib/activity-calendar';
import { DemoRoutine } from '@/components/demo-routine';
import { PreferenceSummary, ProfileIdentity } from '@/components/preference-summary';
import { demoRoutine } from '@/lib/demo-routine';
import { ActivityHeatmap } from '@/components/activity-heatmap';

const mastery = profileSample.mastery;
export default function Profile() {
  const { state, update } = useDemo();
  const [resetting, setResetting] = useState(false);
  const metrics = [
    { label: 'Current streak', value: `${profileSample.currentStreak} days`, Icon: Flame, colour: 'peach' }, { label: 'Longest streak', value: `${profileSample.longestStreak} days`, Icon: Flame, colour: 'yellow' },
    { label: 'Total XP', value: profileSample.xp, Icon: Zap, colour: 'lavender' }, { label: 'Study time', value: profileSample.studyTime, Icon: Clock3, colour: 'blue' },
    { label: 'Quizzes completed', value: state.quizzes, Icon: ListChecks, colour: 'mint' }, { label: 'Flashcard reviews', value: state.reviews, Icon: Layers, colour: 'pink' },
    { label: 'Demo sessions finished', value: Object.values(state.progress).filter(progress => progress.finished).length, Icon: ListChecks, colour: 'mint' },
  ];
  return <>
    <div className="page-head"><h1>Profile</h1><p>Review sample activity and set your demo preferences.</p></div>
    <ProfileIdentity name={state.setup?.name || profileSample.name} caption="Demo student · Sample statistics" />
    <div className="metric-grid page-gap">{metrics.map(({ label, value, Icon, colour }) => <article className="card metric" key={label}><span className={`metric-icon tone-${colour}`}><Icon size={19} /></span><div><small>{label}</small><strong>{value}</strong></div></article>)}</div>
    <div className="dashboard page-gap"><div className="stack"><ActivityHeatmap end={demoDay} byDate={demoActivityByDate(state)} />
    <section className="card stack"><h2>Estimated mastery</h2><p>Sample trend · 41% to 62% over four weeks</p><div className="chart" aria-hidden="true"><ResponsiveContainer width="100%" height="100%"><AreaChart data={mastery} margin={{ top: 10, right: 14, left: -22, bottom: 4 }}><CartesianGrid stroke="var(--border)" vertical={false} /><XAxis dataKey="week" tick={{ fill: 'var(--muted)', fontSize: 11 }} tickLine={false} axisLine={false} /><YAxis domain={[0, 100]} tick={{ fill: 'var(--muted)', fontSize: 11 }} tickLine={false} axisLine={false} unit="%" /><Tooltip formatter={value => [`${value}%`, 'Estimated mastery']} /><Area dataKey="value" type="monotone" stroke="var(--accent-ink)" fill="var(--tone-blue)" strokeWidth={2} isAnimationActive={false} /></AreaChart></ResponsiveContainer></div></section></div>
    <aside className="stack">
      <PreferenceSummary routine={demoRoutine(state)} appearance={state.dark ? 'Dark' : 'Light'} timezone={state.setup?.timezone ?? 'UTC'} setup="/onboarding"
        routineEditor={<DemoRoutine />} accountEditor={<Segmented options={['Light', 'Dark']} value={state.dark ? 'Dark' : 'Light'} onChange={value => update(data => ({ ...data, dark: value === 'Dark' }))} label="Colour theme" />} />
      <button className="button" onClick={() => setResetting(true)}>Reset demo changes</button>
    </aside></div>
    {resetting && <Dialog title="Reset demo changes?" onClose={() => setResetting(false)}><div className="stack page-gap"><p>This restores the sample subjects, activities and preferences in this browser.</p><button className="button primary" onClick={() => { update(() => initial); setResetting(false); }}>Reset demo</button></div></Dialog>}
  </>;
}
