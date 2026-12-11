import type { DayActivity } from '../activity-calendar';

// Learning activity for the Profile heatmap, derived from records the student created by studying. One event is:
//  - a completed notes session (dated by completion);
//  - a flashcard session, once, dated by completion or, if left unfinished, by its last card rating;
//  - a submitted quiz or diagnostic attempt (dated by submission).
// Individual card ratings belong to their session and are never counted separately, so one review session is one
// activity. Generation runs, marking, mastery calculations and page views create no event.
export type ActivityKind = 'Notes' | 'Flashcards' | 'Quiz' | 'Diagnostic';
export type ActivityEvent = { id: string; kind: ActivityKind; at: string; subjectId: string; topicId?: string; assessmentId?: string; cards?: number; completed?: boolean };
export type SessionRow = { id: string; subject_id: string; topic_id: string; kind: 'notes' | 'flashcards'; completed_at: string | null };
export type ReviewRow = { session_id: string; reviewed_at: string };
export type AttemptRow = { id: string; subject_id: string; assessment_id: string; mode: 'practice' | 'diagnostic'; submitted_at: string | null };

export function learningEvents(sessions: SessionRow[], reviews: ReviewRow[], attempts: AttemptRow[]): ActivityEvent[] {
  const ratings = new Map<string, { count: number; last: string }>();
  for (const review of reviews) {
    const entry = ratings.get(review.session_id);
    ratings.set(review.session_id, { count: (entry?.count ?? 0) + 1, last: !entry || review.reviewed_at > entry.last ? review.reviewed_at : entry.last });
  }
  const events: ActivityEvent[] = [];
  const seen = new Set<string>();
  for (const session of sessions) {
    if (seen.has(session.id)) continue;
    seen.add(session.id);
    if (session.kind === 'notes') {
      if (session.completed_at) events.push({ id: session.id, kind: 'Notes', at: session.completed_at, subjectId: session.subject_id, topicId: session.topic_id });
      continue;
    }
    const rated = ratings.get(session.id);
    const at = session.completed_at ?? rated?.last;
    if (at) events.push({ id: session.id, kind: 'Flashcards', at, subjectId: session.subject_id, topicId: session.topic_id, cards: rated?.count ?? 0, completed: !!session.completed_at });
  }
  for (const attempt of attempts) {
    if (!attempt.submitted_at || seen.has(attempt.id)) continue;
    seen.add(attempt.id);
    events.push({ id: attempt.id, kind: attempt.mode === 'diagnostic' ? 'Diagnostic' : 'Quiz', at: attempt.submitted_at, subjectId: attempt.subject_id, assessmentId: attempt.assessment_id });
  }
  return events.sort((a, b) => b.at.localeCompare(a.at));
}

// The calendar day of an instant in the student's time zone (profile setting; UTC when unset or invalid).
export function localDay(iso: string, timezone: string) {
  const format = (zone: string) => {
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(iso));
    const value = (key: string) => parts.find(part => part.type === key)?.value;
    return `${value('year')}-${value('month')}-${value('day')}`;
  };
  try { return format(timezone || 'UTC'); } catch { return format('UTC'); }
}

export function activityByDate(events: ActivityEvent[], timezone: string): ReadonlyMap<string, DayActivity> {
  const days = new Map<string, DayActivity>();
  for (const event of events) {
    const key = localDay(event.at, timezone);
    const day = days.get(key) ?? { total: 0, sample: 0, breakdown: {} };
    day.total += 1;
    day.breakdown = { ...day.breakdown, [event.kind]: (day.breakdown?.[event.kind] ?? 0) + 1 };
    if (event.cards) day.cards = (day.cards ?? 0) + event.cards;
    days.set(key, day);
  }
  return days;
}
