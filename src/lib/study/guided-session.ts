// Interim Guided Study default (Milestone 5A). It only reads saved study records and picks which topic to open; it
// never starts, completes or generates anything. Milestone 5B replaces chooseGuidedSession with the adaptive planner,
// which can return the same GuidedChoice shape, so the Study page does not need to change.
export type SessionActivity = 'notes' | 'flashcards' | 'quiz';
export type TopicSessionProgress = {
  topicId: string;
  started: Partial<Record<SessionActivity, boolean>>;
  completed: Partial<Record<SessionActivity, boolean>>;
  lastActivity: string | null;
};
export type GuidedChoice = { topicId: string | null; reason: 'resume' | 'next' | 'complete' | 'empty' };
const activities: SessionActivity[] = ['notes', 'flashcards', 'quiz'];

export const sessionComplete = (progress?: TopicSessionProgress) => !!progress && activities.every(item => progress.completed[item]);
export const sessionStarted = (progress?: TopicSessionProgress) => !!progress && activities.some(item => progress.started[item] || progress.completed[item]);

// 1. Resume the most recently active unfinished session. 2. Otherwise the first unfinished topic in topic order.
// 3. If every session is complete, select nothing and let the page offer further revision.
export function chooseGuidedSession(topicOrder: string[], progress: Record<string, TopicSessionProgress>): GuidedChoice {
  if (!topicOrder.length) return { topicId: null, reason: 'empty' };
  const resumable = topicOrder.filter(id => sessionStarted(progress[id]) && !sessionComplete(progress[id]))
    .sort((a, b) => (progress[b].lastActivity ?? '').localeCompare(progress[a].lastActivity ?? ''));
  if (resumable.length) return { topicId: resumable[0], reason: 'resume' };
  const next = topicOrder.find(id => !sessionComplete(progress[id]));
  return next ? { topicId: next, reason: 'next' } : { topicId: null, reason: 'complete' };
}

export type SessionRows = {
  sessions: { topic_id: string; kind: 'notes' | 'flashcards'; started_at: string; completed_at: string | null }[];
  quizLinks: { topic_id: string; assessment_id: string }[];
  attempts: { assessment_id: string; started_at: string; submitted_at: string | null }[];
};

// Mirrors the session view's own completion rules: a completed notes or flashcard session, and a submitted attempt on
// a quiz linked to the topic.
export function sessionProgress({ sessions, quizLinks, attempts }: SessionRows): Record<string, TopicSessionProgress> {
  const result: Record<string, TopicSessionProgress> = {};
  const entry = (topic: string) => (result[topic] ??= { topicId: topic, started: {}, completed: {}, lastActivity: null });
  const touch = (item: TopicSessionProgress, at: string | null) => { if (at && (!item.lastActivity || at > item.lastActivity)) item.lastActivity = at; };
  for (const session of sessions) {
    const item = entry(session.topic_id);
    item.started[session.kind] = true;
    if (session.completed_at) item.completed[session.kind] = true;
    touch(item, session.completed_at ?? session.started_at);
  }
  for (const link of quizLinks) {
    for (const attempt of attempts.filter(row => row.assessment_id === link.assessment_id)) {
      const item = entry(link.topic_id);
      item.started.quiz = true;
      if (attempt.submitted_at) item.completed.quiz = true;
      touch(item, attempt.submitted_at ?? attempt.started_at);
    }
  }
  return result;
}
