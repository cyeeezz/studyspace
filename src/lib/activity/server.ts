import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { learningEvents, type ActivityEvent, type AttemptRow, type ReviewRow, type SessionRow } from './events';

export type LearningActivity = { events: ActivityEvent[]; cardReviews: number; assessments: number };

// Read-only and owner-scoped. Covers the heatmap's longest range (a year) plus a margin for time zones, or the whole
// history with `allTime` (XP and streaks are lifetime totals).
export async function readLearningActivity(client: SupabaseClient, owner: string, now = new Date(), allTime = false): Promise<LearningActivity | null> {
  const since = new Date(allTime ? 0 : now.getTime() - 380 * 86_400_000).toISOString();
  const [sessions, reviews, attempts, reviewCount, attemptCount] = await Promise.all([
    client.from('resource_sessions').select('id,subject_id,topic_id,kind,completed_at').eq('owner_id', owner).gte('started_at', since).returns<SessionRow[]>(),
    client.from('card_reviews').select('session_id,reviewed_at').eq('owner_id', owner).gte('reviewed_at', since).returns<ReviewRow[]>(),
    client.from('assessment_attempts').select('id,subject_id,assessment_id,mode,submitted_at').eq('owner_id', owner).not('submitted_at', 'is', null).gte('submitted_at', since).returns<AttemptRow[]>(),
    client.from('card_reviews').select('id', { count: 'exact', head: true }).eq('owner_id', owner),
    client.from('assessment_attempts').select('id', { count: 'exact', head: true }).eq('owner_id', owner).not('submitted_at', 'is', null),
  ]);
  if (sessions.error || reviews.error) return null;
  // Assessment tables arrive in a later migration; without them the activity is study sessions only.
  const submitted = attempts.error ? [] : attempts.data;
  const events = learningEvents(sessions.data, reviews.data, submitted);
  return { events, cardReviews: reviewCount.count ?? reviews.data.length, assessments: attemptCount.count ?? submitted.length };
}
