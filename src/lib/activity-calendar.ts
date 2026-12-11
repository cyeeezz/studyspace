import { addDays, calendarDays, dateKey, demoDay, format, fromKey, profileSample, type Demo } from './demo';
import { learningResource, taskResource } from './resources';
import { activities, activityComplete, type Activity } from './learning';
import { combineResources } from '@/lib/study/combined';

export type ActivityRange = 3 | 6 | 12;
// breakdown counts completed activities by kind; cards is the number of flashcard ratings within them (not added to total).
export type DayActivity = { total: number; sample: number; breakdown?: Partial<Record<Activity | 'Diagnostic', number>>; cards?: number; xp?: number };

export function intensity(total: number) {
  return Math.min(4, Math.max(0, total));
}

export function activityCalendar(end: string, months: ActivityRange) {
  const last = fromKey(end);
  const month = new Date(last.getFullYear(), last.getMonth() - months, 1, 12);
  const monthEnd = new Date(month.getFullYear(), month.getMonth() + 1, 0, 12).getDate();
  month.setDate(Math.min(last.getDate(), monthEnd));
  const start = dateKey(addDays(month, 1));
  const first = calendarDays(fromKey(start), false)[0];
  const weeks = [];
  const labels: { column: number; text: string; name: string }[] = [];
  let previousMonth = '';
  for (let week = first; dateKey(week) <= end; week = addDays(week, 7)) {
    const days = Array.from({ length: 7 }, (_, weekday) => dateKey(addDays(week, weekday)));
    // A month starts in the column containing its first visible day.
    for (const day of days.filter(day => day >= start && day <= end)) {
      const monthKey = day.slice(0, 7);
      if (monthKey === previousMonth) continue;
      const value = fromKey(day);
      if (labels.at(-1)?.column === weeks.length + 1) labels.pop();
      labels.push({ column: weeks.length + 1, text: format(value, { month: 'short' }), name: format(value, { month: 'long', year: 'numeric' }) });
      previousMonth = monthKey;
    }
    weeks.push(days);
  }
  return { start, end, weeks, labels };
}

const sampleStart = activityCalendar(demoDay, 12).start;
const finalSampleStart = dateKey(addDays(fromKey(demoDay), 1 - profileSample.activity.length));
const historical = new Map<string, DayActivity>();
const sampleCounts = [0, 2, 0, 1, 3, 1, 0, 4, 2, 0, 1, 0, 3, 2, 0, 1, 0, 0, 4, 1, 2];
for (let day = fromKey(sampleStart), index = 0, recent = 0; dateKey(day) <= demoDay; day = addDays(day, 1), index++) {
  const key = dateKey(day);
  const total = key >= finalSampleStart
    ? profileSample.activity[recent++]
    : sampleCounts[(index * 11 + Math.floor(index / 9)) % sampleCounts.length];
  if (total) historical.set(key, { total, sample: total });
}

export function demoActivityByDate({ progress, tasks }: Pick<Demo, 'progress' | 'tasks'>): ReadonlyMap<string, DayActivity> {
  const result = new Map(historical);
  const sample = result.get(demoDay)?.sample ?? 0;
  const breakdown: Partial<Record<Activity, number>> = {};
  let completed = 0;
  for (const [key, entry] of Object.entries(progress)) {
    const task = tasks.find(task => task.id === key);
    const [scope, subjectId, topicId] = key.split(':');
    // A combined Free study key lists its topics as a+b+c.
    const resource = task ? taskResource(task) : scope !== 'free' ? undefined : topicId?.includes('+')
      ? combineResources(topicId.split('+').flatMap(id => { const own = learningResource(subjectId, id); return own ? [{ title: id, resource: own }] : []; }))
      : learningResource(subjectId, topicId);
    for (const activity of activities) {
      if (!activityComplete(entry, activity, resource)) continue;
      breakdown[activity] = (breakdown[activity] ?? 0) + 1;
      completed++;
    }
  }
  result.set(demoDay, { total: sample + completed, sample, breakdown: completed ? breakdown : undefined });
  return result;
}
