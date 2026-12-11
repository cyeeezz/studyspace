'use client';

import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { activityCalendar, intensity, type ActivityRange, type DayActivity } from '@/lib/activity-calendar';
import { addDays, dateKey, format, fromKey } from '@/lib/demo';
import styles from './activity-heatmap.module.css';

const ranges = [{ months: 3, label: '3 months' }, { months: 6, label: '6 months' }, { months: 12, label: '1 year' }] as const;
const weekdays = ['Mon', '', 'Wed', '', 'Fri', '', ''];
const empty: DayActivity = { total: 0, sample: 0 };
const steps: Record<string, number> = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 };
const breakdownLabels = { Notes: 'Notes', Flashcards: 'Flashcard sets', Quiz: 'Quizzes', Diagnostic: 'Diagnostics' } as const;

// Shared by the demo (illustrative history) and the personal Profile (persisted learning activity only).
export function ActivityHeatmap({ end, byDate, caption = 'Demo history', emptyMessage }: { end: string; byDate: ReadonlyMap<string, DayActivity>; caption?: string; emptyMessage?: string }) {
  const [range, setRange] = useState<ActivityRange>(6);
  const [selected, setSelected] = useState(end);
  const [hovered, setHovered] = useState<string>();
  const [focused, setFocused] = useState<string>();
  const viewport = useRef<HTMLDivElement>(null);
  const { start, weeks, labels } = activityCalendar(end, range);
  const selectedDay = selected >= start && selected <= end ? selected : end;
  const visibleDay = hovered ?? focused ?? selectedDay;
  const details = byDate.get(visibleDay) ?? empty;
  const rangeLabel = `${format(fromKey(start), { day: 'numeric', month: 'short', ...(start.slice(0, 4) !== end.slice(0, 4) ? { year: 'numeric' } : {}) })} – ${format(fromKey(end), { day: 'numeric', month: 'short', year: 'numeric' })}`;

  useLayoutEffect(() => {
    const element = viewport.current;
    const selectedCell = element?.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
    if (!element || !selectedCell) return;
    const left = selectedCell.getBoundingClientRect().left - element.getBoundingClientRect().left + element.scrollLeft;
    element.scrollLeft = left - element.clientWidth / 2;
  }, [range]);

  function navigate(event: KeyboardEvent<HTMLButtonElement>, day: string) {
    const step = steps[event.key];
    if (step === undefined && event.key !== 'Home' && event.key !== 'End') return;
    event.preventDefault();
    const target = step !== undefined ? dateKey(addDays(fromKey(day), step)) : event.key === 'Home' ? start : end;
    if (target < start || target > end) return;
    setHovered(undefined);
    setSelected(target);
    viewport.current?.querySelector<HTMLButtonElement>(`[data-date="${target}"]`)?.focus();
  }

  return <section className="card stack" aria-labelledby="study-activity-heading">
    <div className="row spread wrap">
      <div><h2 id="study-activity-heading">Study activity</h2><p className={styles.rangeLine}>{rangeLabel} <span aria-hidden>·</span> {caption}</p></div>
      <div className={styles.ranges} role="group" aria-label="Activity date range">
        {ranges.map(({ months, label }) => <button key={months} type="button" aria-pressed={range === months} onClick={() => {
          setHovered(undefined); setFocused(undefined); setSelected(selectedDay < activityCalendar(end, months).start ? end : selectedDay); setRange(months);
        }}>{label}</button>)}
      </div>
    </div>
    <div className={styles.chart}>
      <div className={styles.weekdays} aria-hidden="true">{weekdays.map((label, index) => <span key={index}>{label}</span>)}</div>
      <div className={styles.viewport} ref={viewport} onPointerLeave={() => setHovered(undefined)}>
        <div className={styles.calendar} role="group" aria-label={`Study activity, ${rangeLabel}. Use arrow keys to move between days.`}>
          <div className={styles.months} aria-hidden="true">
            {labels.map(label => <span key={label.name} style={{ gridColumnStart: label.column }} title={label.name}>{label.text}</span>)}
          </div>
          <div className={styles.weeks}>
            {weeks.map(week => <div className={styles.week} key={week[0]}>
              {week.map(day => {
                if (day < start || day > end) return <span className={styles.cell} key={day} aria-hidden="true" data-outside={day > end ? 'future' : 'before'} />;
                const total = byDate.get(day)?.total ?? 0;
                const date = format(fromKey(day), { dateStyle: 'full' });
                return <button type="button" className={styles.cell} data-date={day} data-level={intensity(total)} key={day}
                  aria-label={`${date}, ${total} completed ${total === 1 ? 'activity' : 'activities'}`}
                  aria-pressed={selectedDay === day} tabIndex={selectedDay === day ? 0 : -1}
                  onPointerEnter={event => { if (event.pointerType !== 'touch') setHovered(day); }}
                  onFocus={() => { setFocused(day); setHovered(undefined); }} onBlur={() => setFocused(undefined)}
                  onClick={() => { setSelected(day); setHovered(undefined); }}
                  onKeyDown={event => navigate(event, day)} />;
              })}
            </div>)}
          </div>
        </div>
      </div>
    </div>
    {emptyMessage && <p className={styles.empty}>{emptyMessage}</p>}
    <div className={styles.legend} aria-label="Activity intensity from zero to four or more completed activities">
      <span>Less</span>{[0, 1, 2, 3, 4].map(level => <span key={level} className={styles.cell} data-level={level} aria-hidden="true" />)}<span>More</span>
    </div>
    <div className={styles.details} aria-live="polite" aria-atomic="true">
      <div className={styles.daySummary}><strong>{format(fromKey(visibleDay), { dateStyle: 'full' })}</strong><span>{details.total} completed {details.total === 1 ? 'activity' : 'activities'}</span></div>
      <div className={styles.breakdown}>
        {details.sample > 0 && <span>Sample history <strong>{details.sample}</strong></span>}
        {(Object.keys(breakdownLabels) as (keyof typeof breakdownLabels)[]).map(kind => {
          const count = details.breakdown?.[kind];
          return count ? <span key={kind}>{breakdownLabels[kind]} <strong>{count}</strong></span> : null;
        })}
        {details.cards ? <span>Cards rated <strong>{details.cards}</strong></span> : null}
        {details.xp !== undefined && <span>XP earned <strong>{details.xp}</strong></span>}
      </div>
    </div>
  </section>;
}
