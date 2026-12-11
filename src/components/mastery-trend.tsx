'use client';
import { Area, AreaChart, CartesianGrid, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Colour } from '@/lib/demo';
import type { SubjectSummary } from '@/lib/mastery/engine';
import { stateFor } from '@/lib/mastery/engine';
import { masterySlug } from './mastery-view';
import styles from './mastery-trend.module.css';

// Estimated mastery over time, shared by the demo (labelled sample values) and the personal Profile (weekly replays
// of the mastery engine on marked answers). Null means no marked answers yet: drawn as a gap, never as 0%.
export type TrendRow = { label: string; overall: number | null } & Record<string, number | string | null>;
export type TrendSubject = { id: string; name: string; colour: Colour; summary?: SubjectSummary };

export function MasteryTrend({ rows, subjects = [], caption }: { rows: TrendRow[]; subjects?: TrendSubject[]; caption: string }) {
  const drawn = subjects.filter(subject => rows.some(row => row[subject.id] !== null && row[subject.id] !== undefined));
  return <div className="stack">
    <p>{caption}</p>
    <div className="chart" role="img" aria-label={`Estimated mastery trend. ${caption}`}><ResponsiveContainer width="100%" height="100%">
      <AreaChart data={rows} margin={{ top: 10, right: 14, left: -22, bottom: 4 }}>
        <CartesianGrid stroke="var(--border)" vertical={false} />
        <XAxis dataKey="label" tick={{ fill: 'var(--muted)', fontSize: 11 }} tickLine={false} axisLine={false} />
        <YAxis domain={[0, 100]} tick={{ fill: 'var(--muted)', fontSize: 11 }} tickLine={false} axisLine={false} unit="%" />
        <Tooltip contentStyle={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, color: 'var(--ink)' }}
          formatter={(value, name) => [value === null || value === undefined ? 'Not assessed' : `${value}%`, name]} />
        <Area dataKey="overall" name="Estimated mastery" type="monotone" stroke="var(--accent-ink)" fill="var(--tone-blue)" strokeWidth={2} isAnimationActive={false} connectNulls={false} />
        {drawn.map(subject => <Line key={subject.id} dataKey={subject.id} name={subject.name} type="monotone" stroke={`var(--${subject.colour}-ink)`} strokeWidth={1.6}
          dot={{ r: 2.5, strokeDasharray: '0' }} strokeDasharray="4 3" isAnimationActive={false} connectNulls={false} />)}
      </AreaChart>
    </ResponsiveContainer></div>
    {subjects.length > 0 && <ul className={styles.key}>{subjects.map(({ id, name, colour, summary }) => {
      const value = summary?.mastery ?? null;
      const state = value === null ? 'Unassessed' : stateFor(value);
      return <li key={id} className={`tone-${colour}`}>
        <span className={styles.swatch} aria-hidden="true" /><strong>{name}</strong>
        <span className={`mastery-text mastery-${masterySlug(state)}`}><span className="mastery-dot" aria-hidden="true" />{value === null ? 'Not assessed' : `${state} · ${value}%`}</span>
        <small className="quiet">{summary?.topics ? `${summary.assessedTopics} of ${summary.topics} ${summary.topics === 1 ? 'topic' : 'topics'} assessed` : 'No topics yet'}</small>
      </li>;
    })}</ul>}
  </div>;
}
