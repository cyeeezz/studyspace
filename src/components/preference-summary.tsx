'use client';

import Link from 'next/link';
import { CalendarDays, Compass, Globe2, Moon, UserRound } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { Preferences } from '@/lib/personal-workspace';
import { routineDescription } from '@/lib/study-routine';
import { Dialog } from './ui';

export function PreferenceSummary({ routine, appearance, timezone, setup, routineEditor, accountEditor }: {
  routine: Preferences | null; appearance: string; timezone: string; setup: string;
  routineEditor: ReactNode; accountEditor: ReactNode;
}) {
  const [open, setOpen] = useState<'routine' | 'account'>();
  return <section className="card stack"><h2>Preferences</h2><div className="settings-summary">
    <div className="settings-row"><span className="metric-icon tone-peach"><CalendarDays size={17} /></span>
      <div><h3>Study routine</h3><p>{routine ? routineDescription(routine) : 'No routine saved'}</p></div>
      <button className="text-link" onClick={() => setOpen('routine')} aria-label="Edit study routine">Edit</button>
    </div>
    <div className="settings-row"><span className="metric-icon tone-lavender"><Moon size={17} /></span><div><h3>Appearance</h3><p>{appearance}</p></div><button className="text-link" onClick={() => setOpen('account')} aria-label="Edit appearance">Edit</button></div>
    <div className="settings-row"><span className="metric-icon tone-blue"><Globe2 size={17} /></span><div><h3>Time zone</h3><p>{timezone.replaceAll('_', ' ')}</p></div></div>
    <div className="settings-row"><span className="metric-icon tone-mint"><Compass size={17} /></span><div><h3>Setup</h3></div><Link className="text-link" href={setup}>Review setup</Link></div>
    {open && <Dialog title={open === 'routine' ? 'Edit study routine' : 'Edit personal details'} onClose={() => setOpen(undefined)}><div className="stack page-gap">{open === 'routine' ? routineEditor : accountEditor}</div></Dialog>}
  </div></section>;
}

export function ProfileIdentity({ name, caption }: { name: string; caption: string }) {
  return <section className="card row"><span className="metric-icon tone-peach"><UserRound size={22} /></span><div><h2>{name}</h2><p>{caption}</p></div></section>;
}
