'use client';

import { useState, useSyncExternalStore } from 'react';
import { BookOpen } from 'lucide-react';
import { savePersonal } from '@/app/personal/actions';
import { colours, type Colour } from '@/lib/demo';
import type { Profile } from '@/lib/personal-workspace';
import { PersonalForm } from './form';

const subscribe = () => () => {};
const browserTimezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

export function AboutFields({ profile, suggestion, review = false }: { profile: Profile; suggestion: string; review?: boolean }) {
  return <PersonalForm action={savePersonal.bind(null, 'about', { review })} label="Continue">
    <SetupProfileFields profile={profile} suggestion={suggestion} />
  </PersonalForm>;
}

export function SetupProfileFields({ profile, suggestion }: { profile: Pick<Profile, 'display_name' | 'timezone' | 'appearance'>; suggestion: string }) {
  const detected = useSyncExternalStore(subscribe, browserTimezone, () => 'UTC');
  const [name, setName] = useState(profile.display_name || suggestion);
  const [changedZone, setChangedZone] = useState<string>();
  const zone = changedZone ?? (profile.display_name ? profile.timezone : detected);
  return <>
    <label>Preferred display name<input name="display_name" value={name} onChange={event => setName(event.target.value)} autoComplete="nickname" required maxLength={80} /></label>
    <input type="hidden" name="appearance" value={profile.appearance} />
    <input type="hidden" name="timezone" value={zone} />
    <details className="personal-edit"><summary>Change time zone</summary>
      <label>Time zone<input value={zone} onChange={event => setChangedZone(event.target.value)} maxLength={80} list="setup-timezones" /></label>
      <datalist id="setup-timezones">{[...new Set([detected, profile.timezone, ...(Intl.supportedValuesOf?.('timeZone') ?? [])])].map(value => <option key={value} value={value} />)}</datalist>
      <small>We use your time zone for dates. The default comes from this browser.</small>
    </details>
  </>;
}

export function FirstSubjectFields() {
  return <PersonalForm action={savePersonal.bind(null, 'first-subject', {})} label="Save subject" backSubmit>
    <SetupSubjectFields />
  </PersonalForm>;
}

export function SetupSubjectFields() {
  const [name, setName] = useState('');
  const [colour, setColour] = useState<Colour>('blue');
  return <>
    <label>Subject name<input name="name" value={name} required maxLength={80} onChange={event => setName(event.target.value)} placeholder="e.g. Mathematics" /></label>
    <div className="row wrap">{['Mathematics', 'Biology', 'History'].map(subject => <button type="button" key={subject} className="button small" onClick={() => setName(subject)}>{subject}</button>)}</div>
    <fieldset className="routine-group"><legend>Subject colour</legend>
      <div className="setup-colours">{colours.map(item => <button type="button" key={item} className={`tone-${item}`} aria-label={item} aria-pressed={colour === item} onClick={() => setColour(item)} />)}</div>
      <input type="hidden" name="colour" value={colour} />
    </fieldset>
    <div className={`reading row setup-subject-preview tone-${colour}`}><span className="subject-icon"><BookOpen size={18} aria-hidden="true" /></span><strong>{name.trim() || 'Your subject'}</strong></div>
  </>;
}

export function ManualTopicFields({ subject }: { subject: string }) {
  return <PersonalForm action={savePersonal.bind(null, 'topic', { subject })} label="Add topic" resetOnSave>
    <label>Topic title<input name="title" required maxLength={80} /></label>
    {['summary', 'objectives', 'difficulty', 'parent_id'].map(name => <input key={name} type="hidden" name={name} value="" />)}
  </PersonalForm>;
}
