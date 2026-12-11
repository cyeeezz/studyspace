import { localDay, type ActivityEvent, type ActivityKind } from '@/lib/activity/events';

// Milestone 6A gamification. Every value is derived on the server from records students cannot write directly
// (completed resource sessions, submitted attempts and completed planned sessions), so XP, levels, streaks and
// achievements need no table of their own and cannot be raised from the browser. XP is separate from mastery.
// See docs/GAMIFICATION.md for the rules in plain English.

export const xpRewards = { Notes: 10, Flashcards: 15, Quiz: 20, Diagnostic: 30, plan: 20 } as const satisfies Record<ActivityKind | 'plan', number>;

// Level n needs 100 × n XP to reach level n + 1: level 2 at 100 XP, level 3 at 300, level 4 at 600, level 5 at 1,000.
export const levelStep = 100;
export const streakAchievementDays = 3;

export type Award = { id: string; kind: ActivityKind | 'plan'; day: string; xp: number; repeat: boolean };
export type PlannedRow = { scheduled_date: string; status: string; completed_at: string | null; topic_id: string; activities: string[]; created_at: string };
// Quiz id → the topics it covers (assessment_topics), used to match a submitted quiz to a planned quiz activity.
export type AssessmentTopics = ReadonlyMap<string, ReadonlySet<string>>;
export type AchievementId = 'first-activity' | 'first-flashcards' | 'first-quiz' | 'first-diagnostic' | 'first-plan' | 'steady-streak' | 'two-subjects';
export type Achievement = { id: AchievementId; title: string; description: string; unlockedOn: string | null };
export type Level = { level: number; xp: number; levelStart: number; nextLevel: number; percent: number };
export type Gamification = {
  xp: number; todayXp: number; level: Level; currentStreak: number; longestStreak: number; studiedToday: boolean;
  achievements: Achievement[]; awards: Award[]; planBonusToday: boolean; sample?: boolean;
};

export const achievementCatalogue: Omit<Achievement, 'unlockedOn'>[] = [
  { id: 'first-activity', title: 'First steps', description: 'Complete your first study activity' },
  { id: 'first-flashcards', title: 'Card by card', description: 'Complete your first flashcard session' },
  { id: 'first-quiz', title: 'Put to the test', description: 'Submit your first practice quiz' },
  { id: 'first-diagnostic', title: 'Starting point', description: 'Submit your first diagnostic' },
  { id: 'first-plan', title: 'Plan complete', description: 'Complete every session planned for a day' },
  { id: 'steady-streak', title: 'Steady rhythm', description: `Reach a ${streakAchievementDays}-day study streak` },
  { id: 'two-subjects', title: 'Broad learner', description: 'Complete activities in two subjects' },
];

export function levelFor(xp: number): Level {
  let level = 1;
  while (xp >= levelStep * level * (level + 1) / 2) level++;
  const levelStart = levelStep * level * (level - 1) / 2;
  const nextLevel = levelStep * level * (level + 1) / 2;
  return { level, xp, levelStart, nextLevel, percent: Math.round((xp - levelStart) / (nextLevel - levelStart) * 100) };
}

// A completed activity: notes marked reviewed, a finished flashcard session, or a submitted quiz or diagnostic.
// Flashcard sessions left part-way still appear on the heatmap but earn no XP and do not count towards streaks.
export const rewarded = (event: ActivityEvent) => event.kind !== 'Flashcards' || event.completed !== false;

// One award per activity type, per topic (notes, flashcards) or assessment (quiz, diagnostic), per local day.
// Repeats on the same day stay in the history with 0 XP, so refreshes and repeated completions cannot farm XP,
// while revisiting a topic on a later day (spaced repetition) earns again. Marking never creates an event.
export function activityAwards(events: ActivityEvent[], timezone: string): Award[] {
  const seen = new Set<string>();
  return events.filter(rewarded).sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id)).map(event => {
    const day = localDay(event.at, timezone);
    const key = `${event.kind}:${event.assessmentId ?? event.topicId ?? event.subjectId}:${day}`;
    const repeat = seen.has(key);
    seen.add(key);
    return { id: event.id, kind: event.kind, day, xp: repeat ? 0 : xpRewards[event.kind], repeat };
  });
}

// The daily plan bonus never trusts plan rows alone. A student can choose their own workload (the routine, and
// the plan RPC, are theirs), so a day earns its bonus only when:
//  - it has at least one planned session and none was skipped (skipping forfeits that day's bonus);
//  - every session is marked completed by the server's evidence-based sync; and
//  - every scheduled activity is independently matched by a completed, XP-eligible activity for the same topic
//    (a quiz covering the topic, for quiz activities) on that local day, after the session was created.
// Late or out-of-plan work still earns its own activity XP, never the bonus. At most one bonus per day.
const planKinds: Record<string, ActivityKind> = { notes: 'Notes', flashcards: 'Flashcards', quiz: 'Quiz' };

export function planBonuses(rows: PlannedRow[], events: ActivityEvent[], quizTopics: AssessmentTopics, timezone: string): Award[] {
  const days = new Map<string, PlannedRow[]>();
  for (const row of rows) days.set(row.scheduled_date, [...days.get(row.scheduled_date) ?? [], row]);
  const evidence = events.filter(rewarded).map(event => ({ event, day: localDay(event.at, timezone) }));
  const matched = (row: PlannedRow, activity: string) => evidence.some(({ event, day }) => day === row.scheduled_date && event.at >= row.created_at
    && event.kind === planKinds[activity]
    && (event.kind === 'Quiz' ? !!event.assessmentId && !!quizTopics.get(event.assessmentId)?.has(row.topic_id) : event.topicId === row.topic_id));
  return [...days].filter(([, sessions]) => sessions.length > 0 && sessions.every(row =>
    row.status === 'completed' && row.activities.length > 0 && row.activities.every(activity => matched(row, activity))))
    .map(([date]) => ({ id: `plan:${date}`, kind: 'plan' as const, day: date, xp: xpRewards.plan, repeat: false }))
    .sort((a, b) => a.day.localeCompare(b.day));
}

const shift = (day: string, by: number) => new Date(Date.parse(`${day}T12:00:00Z`) + by * 86_400_000).toISOString().slice(0, 10);
const weekday = (day: string) => (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7; // Monday 0, like the routine

// Streaks count local days with at least one completed activity. Days with no time in the weekly routine are rest
// days: they neither break nor extend a streak. Today never breaks a streak, because there is still time to study.
export function streaks(studyDays: ReadonlySet<string>, today: string, weekdayMinutes?: number[]) {
  const rests = weekdayMinutes && weekdayMinutes.some(minutes => minutes > 0) ? weekdayMinutes.map(minutes => minutes <= 0) : [];
  const isRest = (day: string) => !!rests[weekday(day)];
  const ordered = [...studyDays].filter(day => day <= today).sort();
  let longest = 0, run = 0, reachedOn: string | null = null;
  if (ordered.length) for (let day = ordered[0]; day <= today; day = shift(day, 1)) {
    if (studyDays.has(day)) { run++; if (run > longest) longest = run; if (run === streakAchievementDays && !reachedOn) reachedOn = day; }
    else if (!isRest(day) && day !== today) run = 0;
  }
  let current = studyDays.has(today) ? 1 : 0;
  for (let day = shift(today, -1), checked = 0; checked < 800; day = shift(day, -1), checked++) {
    if (studyDays.has(day)) current++;
    else if (!isRest(day)) break;
  }
  return { current, longest: Math.max(longest, current), reachedOn };
}

export function summarise(events: ActivityEvent[], planned: PlannedRow[], timezone: string, today: string, weekdayMinutes?: number[], quizTopics: AssessmentTopics = new Map()): Gamification {
  const activity = activityAwards(events, timezone);
  const bonuses = planBonuses(planned, events, quizTopics, timezone).filter(award => award.day <= today);
  const awards = [...activity, ...bonuses].sort((a, b) => a.day.localeCompare(b.day));
  const xp = awards.reduce((sum, award) => sum + award.xp, 0);
  const studyDays = new Set(activity.map(award => award.day));
  const streak = streaks(studyDays, today, weekdayMinutes);
  const firstOf = (kind?: Award['kind']) => activity.find(award => !kind || award.kind === kind)?.day ?? null;
  const subjects = new Set<string>();
  let secondSubject: string | null = null;
  for (const event of events.filter(rewarded).sort((a, b) => a.at.localeCompare(b.at))) {
    subjects.add(event.subjectId);
    if (subjects.size === 2) { secondSubject = localDay(event.at, timezone); break; }
  }
  const unlocked: Record<AchievementId, string | null> = {
    'first-activity': firstOf(), 'first-flashcards': firstOf('Flashcards'), 'first-quiz': firstOf('Quiz'), 'first-diagnostic': firstOf('Diagnostic'),
    'first-plan': bonuses[0]?.day ?? null, 'steady-streak': streak.reachedOn ?? (streak.current >= streakAchievementDays ? today : null), 'two-subjects': secondSubject,
  };
  return {
    xp, todayXp: awards.filter(award => award.day === today).reduce((sum, award) => sum + award.xp, 0), level: levelFor(xp),
    currentStreak: streak.current, longestStreak: streak.longest, studiedToday: studyDays.has(today),
    achievements: achievementCatalogue.map(item => ({ ...item, unlockedOn: unlocked[item.id] })), awards, planBonusToday: bonuses.some(award => award.day === today),
  };
}

// What one completion earned, for the subtle notice shown after it: `before` is the summary without this event
// (and before the plan was synced), `after` includes both. Only changes caused by this completion are reported.
export function rewardFor(before: Gamification, after: Gamification, eventId: string) {
  const award = after.awards.find(item => item.id === eventId);
  if (!award) return null;
  const had = new Set(before.achievements.filter(item => item.unlockedOn).map(item => item.id));
  return {
    xp: award.xp, repeat: award.repeat, plan: after.planBonusToday && !before.planBonusToday ? xpRewards.plan : 0,
    levelUp: after.level.level > before.level.level ? after.level.level : null,
    achievements: after.achievements.filter(item => item.unlockedOn && !had.has(item.id)).map(item => item.title),
  };
}
export type Reward = NonNullable<ReturnType<typeof rewardFor>>;
