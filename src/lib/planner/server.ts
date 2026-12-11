import 'server-only';
import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { MasteryOverview } from '../mastery/server';
import type { WorkspaceData } from '../personal-workspace';
import { workspaceDate } from '../personal-workspace';
import { addDays, buildPlan, plannerParams, type DayCapacity, type FixedSession, type PlanActivity, type PlanInput, type SessionView } from './engine';

// Server side of the planner: gathers the student's own records (read-only), and saves a new plan only when the
// planning inputs have changed (recalculation policy in docs/PLANNER.md). No inference is used.
// readiness: what the planner had to work with, so an empty plan can say exactly what is missing.
export type PlanReadiness = { subjects: number; topics: number; studyable: number; minutes: number };
export type PlanView = {
  available: boolean; today: string; sessions: SessionView[]; days: DayCapacity[]; warnings: string[]; change: string | null; generatedAt: string | null;
  readiness?: PlanReadiness;
};
type SessionRow = { id: string; subject_id: string; topic_id: string; scheduled_date: string; minutes: number; activities: PlanActivity[]; done: PlanActivity[]; status: SessionView['status']; pinned: boolean; reason: string; detail: string | null };
type PlanRow = { revision: number; inputs_hash: string | null; parts: Record<string, string> | null; summary: { warnings?: string[]; days?: DayCapacity[]; change?: string | null } | null; horizon_start: string | null; generated_at: string | null };
const missing = (code?: string) => code === 'PGRST202' || code === '42883' || code === '42P01' || code === 'PGRST205';
const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const changeReasons: [string, string][] = [
  ['evidence', 'Your plan was updated after new assessment or study results.'],
  ['sessions', 'Your plan was updated after changes to your sessions.'],
  ['exams', 'Your plan was updated because your exam dates changed.'],
  ['routine', 'Your plan was updated because your study routine changed.'],
  ['map', 'Your plan was updated after changes to your knowledge map.'],
  ['topics', 'Your plan was updated because your topics or materials changed.'],
];

export function planInputs(data: WorkspaceData, mastery: MasteryOverview | null, today: string, extra: {
  resources: { topic_id: string; kind: string }[]; sources: { topic_id: string }[]; quizzes: { topic_id: string }[]; notes: { topic_id: string; completed_at: string }[];
}, fixed: FixedSession[]): PlanInput {
  const next = (subject: string) => data.exams.filter(exam => exam.subject_id === subject && exam.exam_date >= today).map(exam => exam.exam_date).sort()[0] ?? null;
  const count = (rows: { topic_id: string }[], id: string) => rows.filter(row => row.topic_id === id).length;
  return {
    today, fixed,
    subjects: data.subjects.map(subject => ({ id: subject.id, name: subject.name, examDate: next(subject.id) })),
    edges: data.edges.filter(edge => edge.kind === 'prerequisite').map(edge => ({ source: edge.source_id, target: edge.target_id })),
    availability: data.preferences,
    topics: data.topics.map((topic, order) => {
      const view = mastery?.topics[topic.id];
      return {
        id: topic.id, subjectId: topic.subject_id, title: topic.title, order,
        state: view?.state ?? 'Unassessed', mastery: view?.mastery ?? null, confidence: view?.confidence ?? null,
        reviewDue: view?.reviewDue ?? null, pending: view?.outstanding.pending ?? 0, recall: view?.engagement.recall ?? { again: 0, hard: 0, good: 0, easy: 0 },
        resources: { notes: extra.resources.some(row => row.topic_id === topic.id && row.kind === 'notes'), flashcards: extra.resources.some(row => row.topic_id === topic.id && row.kind === 'flashcards'), quizzes: count(extra.quizzes, topic.id), sources: count(extra.sources, topic.id) },
        notesReviewedAt: extra.notes.filter(row => row.topic_id === topic.id).map(row => row.completed_at).sort().at(-1) ?? null,
      };
    }),
  };
}

// Each part is hashed separately so a change can be explained; the whole set decides whether to replan.
export function planParts(input: PlanInput) {
  return {
    day: input.today,
    topics: digest(input.topics.map(topic => [topic.id, topic.subjectId, topic.order, topic.resources])),
    evidence: digest(input.topics.map(topic => [topic.id, topic.state, topic.mastery, topic.confidence, topic.reviewDue?.slice(0, 10) ?? null, topic.pending, topic.recall, topic.notesReviewedAt?.slice(0, 10) ?? null])),
    exams: digest(input.subjects.map(subject => [subject.id, subject.examDate])),
    routine: digest(input.availability),
    map: digest(input.edges),
    sessions: digest(input.fixed.map(session => [session.id, session.status, session.date, session.pinned])),
    version: plannerParams.version,
  };
}

const toView = (row: SessionRow): SessionView => ({ id: row.id, subjectId: row.subject_id, topicId: row.topic_id, date: row.scheduled_date, minutes: row.minutes, activities: row.activities, done: row.done, status: row.status, pinned: row.pinned, reason: row.reason, detail: row.detail ?? '' });

export async function ensurePlan(client: SupabaseClient, owner: string, data: WorkspaceData, mastery: MasteryOverview | null, options: { force?: boolean } = {}): Promise<PlanView> {
  const today = workspaceDate(data.profile.timezone);
  const unavailable: PlanView = { available: false, today, sessions: [], days: [], warnings: [], change: null, generatedAt: null };
  const sync = await client.rpc('sync_study_plan');
  if (sync.error) return unavailable;
  const readSessions = () => client.from('planned_sessions').select('id,subject_id,topic_id,scheduled_date,minutes,activities,done,status,pinned,reason,detail')
    .eq('owner_id', owner).gte('scheduled_date', addDays(today, -62)).order('scheduled_date').order('id').returns<SessionRow[]>();
  const [sessions, plan, resources, sources, links, quizzes, notes] = await Promise.all([
    readSessions(),
    client.from('study_plans').select('revision,inputs_hash,parts,summary,horizon_start,generated_at').eq('owner_id', owner).maybeSingle<PlanRow>(),
    client.from('resources').select('topic_id,kind').eq('owner_id', owner).returns<{ topic_id: string; kind: string }[]>(),
    client.from('topic_material_sources').select('topic_id').eq('owner_id', owner).returns<{ topic_id: string }[]>(),
    client.from('assessment_topics').select('topic_id,assessment_id').eq('owner_id', owner).returns<{ topic_id: string; assessment_id: string }[]>(),
    client.from('assessments').select('id').eq('owner_id', owner).eq('kind', 'quiz').is('archived_at', null).returns<{ id: string }[]>(),
    client.from('resource_sessions').select('topic_id,completed_at').eq('owner_id', owner).eq('kind', 'notes').not('completed_at', 'is', null).returns<{ topic_id: string; completed_at: string }[]>(),
  ]);
  if (sessions.error || plan.error) return missing(sessions.error?.code ?? plan.error?.code) ? unavailable : { ...unavailable, available: true, warnings: ['Your study plan could not be loaded. Refresh the page to try again.'] };
  const quizIds = new Set(quizzes.error ? [] : quizzes.data.map(row => row.id));
  const fixed: FixedSession[] = sessions.data.filter(row => row.status !== 'planned' || row.pinned)
    .map(row => ({ id: row.id, subjectId: row.subject_id, topicId: row.topic_id, date: row.scheduled_date, minutes: row.minutes, status: row.status, pinned: row.pinned }));
  const input = planInputs(data, mastery, today, {
    resources: resources.error ? [] : resources.data, sources: sources.error ? [] : sources.data,
    quizzes: links.error ? [] : links.data.filter(row => quizIds.has(row.assessment_id)), notes: notes.error ? [] : notes.data,
  }, fixed);
  const parts = planParts(input);
  const hash = digest(parts);
  let current = plan.data;
  let rows = sessions.data;
  const result = buildPlan(input);
  // Self-repair: a saved plan with nothing from today onwards, when the planner would schedule something, is rebuilt.
  const empty = !rows.some(row => row.scheduled_date >= today && row.status !== 'missed') && result.sessions.length > 0;
  if (options.force || !current || current.inputs_hash !== hash || current.horizon_start !== today || empty) {
    const previous = current?.parts ?? null;
    const change = previous && previous.day === parts.day ? changeReasons.find(([key]) => previous[key] !== parts[key as keyof typeof parts])?.[1] ?? null : null;
    const summary = { warnings: result.warnings, days: result.days, change };
    const saved = await client.rpc('save_study_plan', {
      p_revision: current?.revision ?? 0, p_hash: hash, p_parts: parts, p_summary: summary, p_start: result.start, p_end: result.end, p_force: !!options.force || empty,
      p_sessions: result.sessions.map(session => ({ subject: session.subjectId, topic: session.topicId, date: session.date, minutes: session.minutes, activities: session.activities, reason: session.reason, detail: session.detail })),
    });
    // A concurrent refresh (40001) already saved a plan for the same inputs; either way, read what is stored.
    if (saved.error && saved.error.code !== '40001') {
      console.warn('[planner] save_study_plan failed', saved.error.code);
      return { ...unavailable, available: true, warnings: ['Your study plan could not be updated. Refresh the page to try again.'] };
    }
    const [reread, replan] = await Promise.all([readSessions(), client.from('study_plans').select('revision,inputs_hash,parts,summary,horizon_start,generated_at').eq('owner_id', owner).maybeSingle<PlanRow>()]);
    if (!reread.error) rows = reread.data;
    if (!replan.error && replan.data) current = replan.data;
    // Evidence for the unexplained empty first plan: log codes and counts only (no personal data) if a save that
    // should have produced sessions is not visible afterwards.
    if (reread.error || replan.error || !replan.data || (result.sessions.length > 0 && !rows.some(row => row.scheduled_date >= today))) {
      console.warn('[planner] plan not visible after save', { saveCode: saved.error?.code ?? null, saved: saved.data ?? null, built: result.sessions.length,
        reread: reread.error?.code ?? rows.length, plan: replan.error?.code ?? (replan.data ? replan.data.revision : 'none'), empty, force: !!options.force });
    }
  }
  if (empty && !options.force) console.warn('[planner] saved plan had no sessions from today; rebuilt', { revision: plan.data?.revision ?? null, built: result.sessions.length });
  const studyable = input.topics.filter(topic => topic.resources.sources > 0 || topic.resources.notes || topic.resources.flashcards || topic.resources.quizzes > 0).length;
  return {
    available: true, today, sessions: rows.map(toView), days: current?.summary?.days ?? [], warnings: current?.summary?.warnings ?? [],
    change: current?.summary?.change ?? null, generatedAt: current?.generated_at ?? null,
    readiness: { subjects: input.subjects.length, topics: input.topics.length, studyable, minutes: input.availability.weekday_minutes.reduce((sum, value) => sum + value, 0) },
  };
}
