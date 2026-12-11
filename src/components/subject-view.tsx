import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { State, SubjectIcon } from './ui';
import type { Colour } from '@/lib/demo';

// Shared Subject page presentation. The demo passes local state handlers; the personal workspace passes links.
export const subjectTabs = ['Topics', 'Knowledge Map', 'Materials', 'Study'] as const;
export type SubjectTab = typeof subjectTabs[number];
export const tabKeys: Record<SubjectTab, string> = { Topics: 'topics', 'Knowledge Map': 'map', Materials: 'materials', Study: 'study' };

type SubjectItem = { id: string; name: string; colour: Colour; mastery: number | null; detail?: string };

export function SubjectCards({ items, selected, hrefFor, onSelect }: { items: SubjectItem[]; selected?: string; hrefFor?: (id: string) => string; onSelect?: (id: string) => void }) {
  return <div className="subject-grid">{items.map(item => {
    const body = <><SubjectIcon subject={item} /><strong>{item.name}</strong><small>{item.detail ?? (item.mastery === null ? 'Not assessed' : `${item.mastery}% estimated mastery`)}</small></>;
    const className = `card subject-select tone-${item.colour}`;
    return hrefFor
      ? <Link key={item.id} className={className} aria-current={item.id === selected ? 'page' : undefined} href={hrefFor(item.id)}>{body}</Link>
      : <button key={item.id} className={className} aria-pressed={item.id === selected} onClick={() => onSelect?.(item.id)}>{body}</button>;
  })}</div>;
}

export function SubjectHeader({ name, detail, action }: { name: string; detail: string; action: ReactNode }) {
  return <div className="row spread"><div><h2>{name}</h2><p>{detail}</p></div>{action}</div>;
}

export function SubjectTabLinks({ value, hrefFor }: { value: SubjectTab; hrefFor: (tab: string) => string }) {
  return <nav className="segmented glass" aria-label="Subject view">{subjectTabs.map(tab =>
    <Link key={tab} aria-current={tab === value ? 'page' : undefined} href={hrefFor(tabKeys[tab])}>{tab}</Link>)}</nav>;
}

export function TopicCards({ colour, topics, empty }: { colour: Colour; topics: { id: string; title: string; summary: string; badge?: ReactNode; actions?: ReactNode }[]; empty: string }) {
  if (!topics.length) return <State>{empty}</State>;
  return <div className="topic-grid">{topics.map(topic => <article className={`reading tone-${colour}`} key={topic.id}>
    <h3>{topic.title}</h3>{topic.badge}{topic.summary && <p>{topic.summary}</p>}{topic.actions}
  </article>)}</div>;
}

export function SubjectStudyActions({ studyHref, diagnosticHref, diagnosticLabel }: { studyHref: string; diagnosticHref?: string; diagnosticLabel: string }) {
  return <><p>Open free study with this subject selected.</p><Link className="button primary" href={studyHref}>Open subject study <ArrowRight size={17} /></Link>
    {diagnosticHref && <Link className="text-link" href={diagnosticHref}>{diagnosticLabel}</Link>}</>;
}
