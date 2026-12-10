'use client';

import { useState } from 'react';
import { CalendarDays, ChevronDown, Minus, Plus } from 'lucide-react';
import { savePersonal } from '@/app/personal/actions';
import { weekdays, type Preferences } from '@/lib/personal-workspace';
import { durationLabel, independentWeeklyLimit, newRoutine, routineSummary } from '@/lib/study-routine';
import { PersonalForm } from './form';

function DurationControl({ label, value, min = 0, max, onChange, presets }: {
  label: string; value: number; min?: number; max: number; onChange: (value: number) => void; presets?: readonly number[];
}) {
  const [exact, setExact] = useState(false);
  const change = (next: number) => onChange(Math.min(max, Math.max(min, next)));
  return <div className="duration-control" role="group" aria-label={label}>
    <div className="row compact">
      <button type="button" className="icon-button" aria-label={`Decrease ${label}`} disabled={value <= min} onClick={() => { setExact(false); change(value - 5); }}><Minus size={16} /></button>
      <button type="button" className="button small duration-value" aria-expanded={exact} aria-label={`${label}: ${durationLabel(value)}. Enter exact duration`} onClick={() => setExact(!exact)}>{durationLabel(value)}</button>
      <button type="button" className="icon-button" aria-label={`Increase ${label}`} disabled={value >= max} onClick={() => { setExact(false); change(value + 5); }}><Plus size={16} /></button>
    </div>
    {exact && presets && <div className="row wrap" aria-label="Session presets">{presets.map(minutes => <button type="button" className="button small" key={minutes} onClick={() => { change(minutes); setExact(false); }}>{minutes} min</button>)}</div>}
    {exact && <label>Exact duration (h:mm)<input aria-label={`Exact ${label}`} required inputMode="text" pattern="[0-9]{1,2}:[0-5][0-9]"
      defaultValue={`${Math.floor(value / 60)}:${String(value % 60).padStart(2, '0')}`}
      onChange={event => {
        const match = /^(\d{1,2}):([0-5]\d)$/.exec(event.target.value);
        const candidate = match ? Number(match[1]) * 60 + Number(match[2]) : -1;
        event.target.setCustomValidity(candidate < min || candidate > max ? `Enter a duration between ${durationLabel(min)} and ${durationLabel(max)} in h:mm format.` : '');
        if (candidate >= min && candidate <= max) change(candidate);
      }} /></label>}
  </div>;
}

export function RoutineFields({ initial }: { initial: Preferences }) {
  const [days, setDays] = useState(initial.weekday_minutes);
  const [target, setTarget] = useState(initial.weekday_minutes.find(Boolean) ?? 60);
  const [session, setSession] = useState(initial.session_minutes);
  const [cap, setCap] = useState(() => independentWeeklyLimit(initial));
  const [customDays, setCustomDays] = useState(new Set(initial.weekday_minutes.filter(Boolean)).size > 1);
  const uneven = new Set(days.filter(Boolean)).size > 1;
  const { total, active, effective } = routineSummary(days, cap);

  function applyTarget(value: number) {
    setTarget(value);
    setDays(previous => previous.map(minutes => minutes ? value : 0));
  }

  return <>
    {weekdays.map((day, index) => <input type="hidden" key={day} name={day} value={days[index]} />)}
    <input type="hidden" name="session_minutes" value={session} />
    <input type="hidden" name="weekly_limit" value={cap ?? total} />
    <fieldset className="routine-group">
      <legend>Daily study duration</legend>
      {uneven ? <div className="row wrap"><span className="quiet">Different durations by day</span><button type="button" className="button small" onClick={() => applyTarget(target)}>Use {durationLabel(target)} on selected days</button></div>
        : <DurationControl label="daily duration" value={days.find(Boolean) ?? target} min={1} max={1440} onChange={applyTarget} />}
    </fieldset>
    <fieldset className="routine-group">
      <legend>Study days</legend>
      <div className="routine-days">{weekdays.map((day, index) => <button type="button" key={day}
        aria-label={day} aria-pressed={days[index] > 0} onClick={() => setDays(previous => previous.map((minutes, position) => position === index ? (minutes ? 0 : target) : minutes))}>{day.slice(0, 3)}</button>)}</div>
      <button type="button" className="text-link" aria-expanded={customDays} onClick={() => setCustomDays(!customDays)}>Customise each day <ChevronDown size={15} /></button>
      {customDays && <div className="routine-day-list">{weekdays.map((day, index) => <div className="routine-day-row" key={day}><span>{day}</span>
        <DurationControl label={day + ' availability'} value={days[index]} max={1440} onChange={value => setDays(previous => previous.map((minutes, position) => position === index ? value : minutes))} />
      </div>)}</div>}
    </fieldset>
    <fieldset className="routine-group">
      <legend>Preferred session duration</legend>
      <DurationControl label="session duration" value={session} min={5} max={180} presets={[15, 25, 45, 60]} onChange={setSession} />
      <small>Sessions can be shorter to fit your day.</small>
    </fieldset>
    <div className="routine-summary">
      <CalendarDays size={19} aria-hidden="true" />
      <div><strong>Weekly study time</strong><p aria-live="polite">{active ? `${durationLabel(total)} across ${active} study ${active === 1 ? 'day' : 'days'}.` : 'No study days selected.'}
        {effective < total && ` Current cap: ${durationLabel(effective)}.`}</p></div>
    </div>
    {cap !== undefined && <details className="personal-edit routine-limit"><summary>Existing weekly cap · {durationLabel(cap)}</summary>
      <p>This cap stays in place. Available study time is the smaller of the cap and your selected days’ total.</p>
      <button type="button" className="button small" onClick={() => setCap(undefined)}>Use calculated weekly time</button>
    </details>}
  </>;
}

export function StudyRoutine({ preferences, saved, setup = false, review = false }: { preferences: Preferences; saved: boolean; setup?: boolean; review?: boolean }) {
  return <PersonalForm action={savePersonal.bind(null, 'routine', setup ? { step: 2, review } : {})} label={setup ? 'Continue' : 'Save study routine'} backSubmit={setup}>
    <RoutineFields initial={saved ? preferences : newRoutine} />
  </PersonalForm>;
}
