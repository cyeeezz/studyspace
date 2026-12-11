import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { readLearningActivity } from '@/lib/activity/server';
import type { ActivityEvent } from '@/lib/activity/events';
import { workspaceDate } from '@/lib/personal-workspace';
import { rewardFor, summarise, type AssessmentTopics, type Gamification, type PlannedRow, type Reward } from './rules';

type Settings = { timezone: string; weekdayMinutes?: number[] };

// Owner-scoped reads through the ordinary user client. The plan table arrives with migration 9; without it there
// are simply no plan bonuses.
async function readPlanned(client: SupabaseClient, owner: string) {
  const { data, error } = await client.from('planned_sessions').select('scheduled_date,status,completed_at,topic_id,activities,created_at').eq('owner_id', owner).returns<PlannedRow[]>();
  return error ? [] : data;
}

async function readQuizTopics(client: SupabaseClient, owner: string): Promise<AssessmentTopics> {
  const { data, error } = await client.from('assessment_topics').select('assessment_id,topic_id').eq('owner_id', owner).returns<{ assessment_id: string; topic_id: string }[]>();
  const map = new Map<string, Set<string>>();
  for (const row of error ? [] : data) map.set(row.assessment_id, (map.get(row.assessment_id) ?? new Set()).add(row.topic_id));
  return map;
}

async function readSettings(client: SupabaseClient, owner: string): Promise<Settings> {
  const [profile, preferences] = await Promise.all([
    client.from('profiles').select('timezone').eq('owner_id', owner).maybeSingle<{ timezone: string }>(),
    client.from('study_preferences').select('weekday_minutes').eq('owner_id', owner).maybeSingle<{ weekday_minutes: number[] }>(),
  ]);
  return { timezone: profile.data?.timezone || 'UTC', weekdayMinutes: preferences.data?.weekday_minutes };
}

export async function readGamification(client: SupabaseClient, owner: string, settings: Settings, events: ActivityEvent[]): Promise<Gamification> {
  const [planned, quizTopics] = await Promise.all([readPlanned(client, owner), readQuizTopics(client, owner)]);
  return summarise(events, planned, settings.timezone, workspaceDate(settings.timezone), settings.weekdayMinutes, quizTopics);
}

// The XP, plan bonus, level and achievements a just-recorded completion earned. Called by the completion routes
// after the server has recorded the evidence; it syncs the plan so a finished day earns its bonus straight away.
// Failure here never affects the completion itself.
export async function completionReward(client: SupabaseClient, owner: string, eventId: string): Promise<Reward | null> {
  try {
    const [settings, activity, plannedBefore, quizTopics] = await Promise.all([readSettings(client, owner), readLearningActivity(client, owner, new Date(), true), readPlanned(client, owner), readQuizTopics(client, owner)]);
    if (!activity) return null;
    await client.rpc('sync_study_plan');
    const today = workspaceDate(settings.timezone);
    const before = summarise(activity.events.filter(event => event.id !== eventId), plannedBefore, settings.timezone, today, settings.weekdayMinutes, quizTopics);
    const after = summarise(activity.events, await readPlanned(client, owner), settings.timezone, today, settings.weekdayMinutes, quizTopics);
    return rewardFor(before, after, eventId);
  } catch {
    return null;
  }
}
