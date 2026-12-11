import { z } from 'zod';
import { colours, type Colour } from './demo';

export const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;
export const appearances = ['system', 'light', 'dark'] as const;
export const uuid = z.uuid();
const integerField = (min: number, max: number) => z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(min).max(max));
const optionalId = z.union([uuid, z.literal('').transform(() => null)]);
const optionalDate = z.union([z.iso.date(), z.literal('').transform(() => null)]);
export const profileInput = z.object({
  display_name: z.string().trim().min(1).max(80),
  timezone: z.string().trim().min(1).max(80).refine(value => {
    if (!/^[A-Za-z][A-Za-z0-9_+\-/]*$/.test(value)) return false;
    try { new Intl.DateTimeFormat('en-GB', { timeZone: value }); return true; } catch { return false; }
  }),
  appearance: z.enum(appearances),
});
export const availabilityInput = z.object({
  weekday_minutes: z.array(integerField(0, 1440)).length(7),
  weekly_limit: integerField(0, 10080),
});
export const durationInput = z.object({ session_minutes: integerField(5, 180) });
export function readRoutine(form: FormData): Preferences | null {
  const availability = availabilityInput.safeParse({ weekday_minutes: weekdays.map(day => form.get(day)), weekly_limit: form.get('weekly_limit') });
  const duration = durationInput.safeParse({ session_minutes: form.get('session_minutes') });
  return availability.success && duration.success ? { ...availability.data, ...duration.data } : null;
}
export const subjectInput = z.object({ name: z.string().trim().min(1).max(80), colour: z.enum(colours) });
export const examInput = z.object({
  title: z.string().trim().min(1).max(100), exam_date: z.iso.date(), reminder_date: optionalDate,
}).refine(data => !data.reminder_date || data.reminder_date <= data.exam_date);
export const topicInput = z.object({
  title: z.string().trim().min(1).max(80), summary: z.string().trim().max(2000), objectives: z.string().trim().max(2000),
  difficulty: z.union([integerField(1, 5), z.literal('').transform(() => null)]), parent_id: optionalId,
});
export const edgeInput = z.object({
  source_id: uuid, target_id: uuid, kind: z.enum(['prerequisite', 'related']),
}).refine(edge => edge.source_id !== edge.target_id);
export const relationshipChangesInput = z.object({
  remove: z.array(uuid).max(100),
  add: z.array(z.object({ source: uuid, target: uuid, kind: z.enum(['prerequisite', 'related']) })).max(100),
}).refine(changes => changes.remove.length + changes.add.length > 0);
export const positionInput = z.object({ x: z.number().min(-100000).max(100000), y: z.number().min(-100000).max(100000) });

export type Profile = { display_name: string; timezone: string; appearance: typeof appearances[number]; onboarding_step: number };
export type Preferences = { weekday_minutes: number[]; weekly_limit: number; session_minutes: number };
export type PersonalSubject = { id: string; name: string; colour: Colour };
export type Exam = { id: string; subject_id: string; title: string; exam_date: string; reminder_date: string | null };
export type PersonalTopic = {
  id: string; subject_id: string; title: string; summary: string; objectives: string; parent_id: string | null;
  difficulty: number | null; position_x: number | null; position_y: number | null;
};
export type PersonalEdge = { id: string; subject_id: string; source_id: string; target_id: string; kind: 'prerequisite' | 'related' };
export const defaultProfile: Profile = { display_name: '', timezone: 'UTC', appearance: 'system', onboarding_step: 1 };
export const defaultPreferences: Preferences = { weekday_minutes: [0, 0, 0, 0, 0, 0, 0], weekly_limit: 0, session_minutes: 25 };
export type WorkspaceData = {
  profile: Profile; preferences: Preferences; hasPreferences: boolean; subjects: PersonalSubject[]; exams: Exam[]; topics: PersonalTopic[]; edges: PersonalEdge[];
};

export function workspaceDate(timezone: string, now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const value = (key: string) => parts.find(part => part.type === key)?.value;
  return `${value('year')}-${value('month')}-${value('day')}`;
}
