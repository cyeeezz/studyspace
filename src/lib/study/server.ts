import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { sessionProgress, type SessionRows, type TopicSessionProgress } from './guided-session';

// Read-only, owner- and subject-scoped. Missing assessment tables or a failed read leave progress empty, which falls
// back to topic order rather than blocking Guided Study.
export async function readSessionProgress(client: SupabaseClient, owner: string, subject: string): Promise<Record<string, TopicSessionProgress>> {
  const [sessions, quizzes, links, attempts] = await Promise.all([
    client.from('resource_sessions').select('topic_id,kind,started_at,completed_at').eq('owner_id', owner).eq('subject_id', subject).returns<SessionRows['sessions']>(),
    client.from('assessments').select('id').eq('owner_id', owner).eq('subject_id', subject).eq('kind', 'quiz').is('archived_at', null).returns<{ id: string }[]>(),
    client.from('assessment_topics').select('topic_id,assessment_id').eq('owner_id', owner).eq('subject_id', subject).returns<SessionRows['quizLinks']>(),
    client.from('assessment_attempts').select('assessment_id,started_at,submitted_at').eq('owner_id', owner).eq('subject_id', subject).returns<SessionRows['attempts']>(),
  ]);
  const quizIds = new Set(quizzes.error ? [] : quizzes.data.map(row => row.id));
  return sessionProgress({
    sessions: sessions.error ? [] : sessions.data,
    quizLinks: links.error ? [] : links.data.filter(link => quizIds.has(link.assessment_id)),
    attempts: attempts.error ? [] : attempts.data,
  });
}
