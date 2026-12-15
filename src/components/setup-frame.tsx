import Link from 'next/link';
import { BookOpen, Check, Compass, UserRound } from 'lucide-react';
import type { ReactNode } from 'react';

const stages = [
  { title: 'Let’s make it yours.', name: 'About you', text: 'Choose the name you’d like to see in your workspace.', Icon: UserRound, tone: 'peach' },
  { title: 'Your study routine', name: 'Your study routine', text: 'Pick a pace that fits your week. You can change it any time.', Icon: Compass, tone: 'blue' },
  { title: 'Your first subject', name: 'Your first subject', text: 'Start with one subject. You can add the rest later.', Icon: BookOpen, tone: 'lavender' },
  { title: 'You’re ready.', name: 'You’re ready', text: 'Here’s what you’ve saved for your workspace.', Icon: Check, tone: 'mint' },
];

// Shared final-step summary of the first week's plan (demo: sample tasks; personal: the saved plan). Minutes are
// planning estimates. A diagnostic is optional: topics without results start with an introduction.
export function FirstWeek({ sessions, minutes, missing, sample }: { sessions: number; minutes: number; missing?: ReactNode; sample?: boolean }) {
  return <div><dt>Your first week</dt><dd>{sessions ? `${sessions} planned ${sessions === 1 ? 'session' : 'sessions'} · about ${minutes} minutes${sample ? ' · sample' : ''}` : 'No sessions yet'}
    {missing && <small className="block">{missing}</small>}<small className="block">A diagnostic is optional. Topics without results start with an introduction and a short quiz.</small></dd></div>;
}

export function SetupFrame({ stage, exit, review, children }: { stage: number; exit: string; review?: boolean; children: ReactNode }) {
  const { title, text, Icon, tone } = stages[stage - 1];
  return <div className="setup-shell" data-setup-stage={stage}>
    <div className="setup-progress">
      <div role="progressbar" aria-label={stages[stage - 1].name} aria-valuenow={stage} aria-valuemin={1} aria-valuemax={4}>
        {stages.map(({ name }, index) => <span key={name} className={index < stage ? 'current' : ''} />)}
      </div>
      <small>{stage} of 4</small>
    </div>
    <section className="setup-panel stack" aria-labelledby="setup-title">
      <header className="setup-heading">
        <span className={`metric-icon tone-${tone}`}><Icon size={28} aria-hidden="true" /></span>
        <h1 id="setup-title">{review && stage === 3 ? 'Your subjects' : title}</h1><p>{review && stage === 3 ? 'Review what you’ve saved and manage changes in Subjects.' : text}</p>
      </header>
      {children}
    </section>
    <Link href={exit} className="text-link setup-leave">Leave setup</Link>
  </div>;
}
