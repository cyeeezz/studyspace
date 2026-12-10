import { calendarDays, dateKey, format, type Colour } from '@/lib/demo';

type CalendarEntry = { id: string; date: string; title: string; colour: Colour; exam?: boolean };

export function CalendarGrid({ anchor, month, day, events, onSelect }: {
  anchor: Date; month: boolean; day: string; events: CalendarEntry[]; onSelect: (date: string) => void;
}) {
  return <div className={`calendar-grid ${month ? 'month-view' : 'week-view'}`}>
    {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(label => <span className="weekday" key={label}>{label}</span>)}
    {calendarDays(anchor, month).map(value => {
      const key = dateKey(value);
      const entries = events.filter(entry => entry.date === key);
      const exams = entries.filter(entry => entry.exam).length;
      return <button className="calendar-day" key={key} aria-pressed={day === key} aria-label={`${format(value, { dateStyle: 'full' })}, ${entries.length - exams} study tasks, ${exams} exams`} onClick={() => onSelect(key)}>
        <strong>{value.getDate()}</strong>
        {entries.map(entry => <span className={`event ${entry.exam ? 'exam ' : ''}tone-${entry.colour}`} key={entry.id}>{entry.title}</span>)}
      </button>;
    })}
  </div>;
}
