import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowRight, BookOpen, Layers, ListChecks } from 'lucide-react';
import { Progress } from './ui';
import type { Colour } from '@/lib/demo';

// Shared Study page presentation. The demo passes browser-local state and handlers; the personal workspace passes
// links and its own Supabase-backed data. Keeping the markup here stops the two versions drifting apart.
export const studyModes = ['Guided study', 'Free study'] as const;
export type StudyMode = typeof studyModes[number];
export const activityIcons = { Notes: BookOpen, Flashcards: Layers, Quiz: ListChecks } as const;
export type StudyActivity = keyof typeof activityIcons;

export function StudyHead({ switcher, diagnostic }: { switcher: ReactNode; diagnostic?: ReactNode }) {
  return <div className="page-head row spread wrap"><div><h1>Study</h1><p>Work through a session or practise a topic independently.</p>{diagnostic}</div>{switcher}</div>;
}

export function StudyModeLinks({ value, hrefFor }: { value: StudyMode; hrefFor: (mode: 'guided' | 'free') => string }) {
  return <nav className="segmented glass" aria-label="Study mode">{studyModes.map(mode =>
    <Link key={mode} aria-current={mode === value ? 'page' : undefined} href={hrefFor(mode === 'Guided study' ? 'guided' : 'free')}>{mode}</Link>)}</nav>;
}

export function StudyColumns({ main, aside }: { main: ReactNode; aside: ReactNode }) {
  return <div className="dashboard study-layout"><div className="stack">{main}</div><aside className="stack">{aside}</aside></div>;
}

export function SessionHeading({ colour, subject, label, title, detail, extra }: { colour: Colour; subject: string; label: string; title: string; detail?: string; extra?: ReactNode }) {
  return <header className={`session-heading tone-${colour}`}><div className="row spread wrap"><span className="session-subject">{subject} · {label}</span>{extra}</div><h2>{title}</h2>{detail && <p>{detail}</p>}</header>;
}

export function SessionOverview({ completed, total, recommended, resume, children }: { completed: number; total: number; recommended?: string; resume?: ReactNode; children?: ReactNode }) {
  return <div className="session-overview stack"><div className="row spread wrap"><strong>Session progress</strong><span>{completed}/{total} activities complete</span></div>
    <Progress value={Math.round(completed / Math.max(1, total) * 100)} label="Session progress" />
    {recommended && <div className="row spread wrap"><span className="quiet">Recommended next · {recommended}</span>{resume}</div>}
    {children}</div>;
}

export function ActivityButtons({ label, items }: { label: string; items: { key: StudyActivity; status: string; pressed: boolean; onSelect: () => void }[] }) {
  return <div className="activity-list" role="group" aria-label={label}>{items.map(item => {
    const Icon = activityIcons[item.key];
    return <button key={item.key} className="activity-button" aria-pressed={item.pressed} onClick={item.onSelect}><Icon size={18} /><span><strong>{item.key}</strong><small>{item.status}</small></span></button>;
  })}</div>;
}

export function ContinueButton({ to, onClick }: { to: string; onClick: () => void }) {
  return <button className="button primary" onClick={onClick}>{to} <ArrowRight size={17} /></button>;
}

export function TopicSelects({ subjects, subject, topics, topic, onSubject, onTopic }: {
  subjects: { id: string; name: string }[]; subject: string; topics: { id: string; title: string }[]; topic: string;
  onSubject: (id: string) => void; onTopic: (id: string) => void;
}) {
  return <div className="card stack">
    <label>Subject<select value={subject} onChange={event => onSubject(event.target.value)}>{!subjects.length && <option value="">No subjects</option>}{subjects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
    <label>Topic<select value={topic} onChange={event => onTopic(event.target.value)}>{!topic && <option value="">{topics.length ? 'Choose a topic' : 'No topics'}</option>}{topics.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
  </div>;
}

export function SessionCard({ colour, title, meta, detail, children }: { colour: Colour; title: string; meta: string; detail?: string; children?: ReactNode }) {
  return <details className={`task tone-${colour}`}><summary><span className="task-icon"><BookOpen size={20} /></span><span className="task-body"><strong>{title}</strong><small>{meta}</small></span><span className="chevron" aria-hidden>⌄</span></summary>
    <div className="task-detail">{detail && <p>{detail}</p>}{children}</div></details>;
}
