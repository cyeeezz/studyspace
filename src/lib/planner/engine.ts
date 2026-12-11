// Milestone 5B: deterministic adaptive study planner. Pure functions only: no database, no clock, no AI.
// Mastery and evidence levels come from the 5A mastery engine; this module turns them into topic priorities, then
// allocates sessions to the student's available time. See docs/PLANNER.md for the rules and their reasons.
import type { Confidence, MasteryState } from '../mastery/engine';

export type PlanActivity = 'notes' | 'flashcards' | 'quiz';

export const plannerParams = {
  version: 'planner-v1',
  // Proposed starting weights from the brief; each factor is normalised to 0–1, so a priority is 0–1.
  weights: { mastery: 0.35, exam: 0.30, evidence: 0.15, revision: 0.15, prerequisite: 0.05 },
  // An unassessed topic's mastery is unknown, not zero. Its gap of 0.4 (as if about 60%) plus its full evidence gap
  // places it below a topic with evidence of weakness (Needs attention) and above Developing topics.
  unassessedGap: 0.4,
  evidenceGap: { none: 1, 'Limited evidence': 0.67, 'Moderate evidence': 0.33, 'Strong evidence': 0 } as Record<string, number>,
  // Exam urgency is 1 within urgentDays and falls linearly to 0 at windowDays; no exam or a past exam is 0.
  exam: { urgentDays: 3, windowDays: 42 },
  // Revision urgency is 1 when a review is due and rises over the week before it.
  revisionLeadDays: 7,
  // Self-rated recall is study activity, not mastery: mostly Again/Hard ratings only make a review more urgent.
  recall: { minimumRatings: 4, weakShare: 0.5, urgency: 0.5 },
  // Prerequisite importance: dependents (direct and indirect) that are not yet secure, capped at this many.
  prerequisiteCap: 3,
  horizonDays: 7,
  minimumSessionMinutes: 10,
  // Estimated activity durations (planning estimates, not recorded study time).
  activityMinutes: { notes: 10, flashcards: 8, quiz: 12 } as Record<PlanActivity, number>,
  // Fairness: each further session for a subject in the horizon multiplies its topics' priority by this.
  subjectDecay: 0.75,
  // A topic may recur in the horizon only after this many days, at this share of its priority, at most this often.
  repeatGapDays: 3, repeatFactor: 0.5, maxSessionsPerTopic: 2,
  // Below this effective priority a slot is left free for optional study rather than filled.
  minimumPriority: 0.08,
  // Weak, overdue and limited-evidence topics want a second session in the horizon when there is time.
  notesRecentDays: 14,
};

export type PlanSubject = { id: string; name: string; examDate: string | null };
export type PlanTopic = {
  id: string; subjectId: string; title: string; order: number;
  state: MasteryState; mastery: number | null; confidence: Confidence | null;
  reviewDue: string | null; pending: number; recall: { again: number; hard: number; good: number; easy: number };
  resources: { notes: boolean; flashcards: boolean; quizzes: number; sources: number };
  notesReviewedAt: string | null;
};
export type PlanEdge = { source: string; target: string };
export type Availability = { weekday_minutes: number[]; weekly_limit: number; session_minutes: number };
export type FixedSession = { id: string; subjectId: string; topicId: string; date: string; minutes: number; status: 'planned' | 'in_progress' | 'completed' | 'skipped' | 'missed'; pinned: boolean };
export type PlanInput = { today: string; subjects: PlanSubject[]; topics: PlanTopic[]; edges: PlanEdge[]; availability: Availability; fixed: FixedSession[] };

export type Factor = keyof typeof plannerParams.weights;
export type Category = 'weak' | 'unassessed' | 'limited-evidence' | 'review-due' | 'progressing' | 'secure';
export type TopicPriority = { topicId: string; subjectId: string; score: number; factors: Record<Factor, number>; category: Category; dependents: string[] };
export type PlannedSession = {
  key: string; subjectId: string; topicId: string; date: string; minutes: number; activities: PlanActivity[];
  reason: string; detail: string; priority: number; supports?: string;
};
export type DayCapacity = { date: string; available: number; fixed: number; planned: number };
export type PlanResult = { version: string; start: string; end: string; sessions: PlannedSession[]; days: DayCapacity[]; priorities: TopicPriority[]; warnings: string[] };

// Dates are YYYY-MM-DD calendar days in the student's time zone; arithmetic is done in UTC to avoid DST shifts.
const DAY = 86_400_000;
const toTime = (date: string) => Date.parse(`${date}T00:00:00Z`);
export const addDays = (date: string, days: number) => new Date(toTime(date) + days * DAY).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => Math.round((toTime(to) - toTime(from)) / DAY);
const weekdayIndex = (date: string) => (new Date(toTime(date)).getUTCDay() + 6) % 7; // Monday 0
const weekKey = (date: string) => addDays(date, -weekdayIndex(date));
const clamp = (value: number) => Math.min(1, Math.max(0, value));
const round3 = (value: number) => Math.round(value * 1000) / 1000;
const longDate = (date: string) => new Date(toTime(date)).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

// Topics that (directly or indirectly) depend on each topic through prerequisite edges. Cycles are rejected by the
// database; the visited set still makes this safe on any input.
export function dependentsOf(edges: PlanEdge[]) {
  const children = new Map<string, string[]>();
  for (const edge of edges) children.set(edge.source, [...(children.get(edge.source) ?? []), edge.target]);
  const result = new Map<string, string[]>();
  for (const source of children.keys()) {
    const seen = new Set<string>();
    const stack = [...(children.get(source) ?? [])];
    while (stack.length) {
      const next = stack.pop()!;
      if (seen.has(next) || next === source) continue;
      seen.add(next);
      stack.push(...(children.get(next) ?? []));
    }
    result.set(source, [...seen].sort());
  }
  return result;
}

const secure = (topic: PlanTopic) => topic.state === 'Strong' && (topic.confidence === 'Strong evidence' || topic.confidence === 'Moderate evidence');

export function topicPriority(topic: PlanTopic, subject: PlanSubject | undefined, today: string, dependents: string[], topicsById: Map<string, PlanTopic>): TopicPriority {
  const p = plannerParams;
  const assessed = topic.mastery !== null;
  const mastery = assessed ? clamp((100 - topic.mastery!) / 100) : p.unassessedGap;
  const examDays = subject?.examDate ? daysBetween(today, subject.examDate) : null;
  const exam = examDays === null || examDays < 0 ? 0 : examDays <= p.exam.urgentDays ? 1 : clamp(1 - (examDays - p.exam.urgentDays) / (p.exam.windowDays - p.exam.urgentDays));
  const evidence = p.evidenceGap[topic.confidence ?? 'none'];
  let revision = 0;
  if (assessed && topic.reviewDue) {
    const until = daysBetween(today, topic.reviewDue.slice(0, 10));
    revision = until <= 0 ? 1 : clamp(1 - until / p.revisionLeadDays);
  }
  const ratings = topic.recall.again + topic.recall.hard + topic.recall.good + topic.recall.easy;
  if (ratings >= p.recall.minimumRatings && (topic.recall.again + topic.recall.hard) / ratings >= p.recall.weakShare) revision = Math.max(revision, p.recall.urgency);
  const open = dependents.filter(id => { const dependent = topicsById.get(id); return dependent && !secure(dependent); });
  const prerequisite = secure(topic) ? 0 : clamp(open.length / p.prerequisiteCap);
  const factors = { mastery: round3(mastery), exam: round3(exam), evidence: round3(evidence), revision: round3(revision), prerequisite: round3(prerequisite) };
  const score = round3((Object.keys(factors) as Factor[]).reduce((sum, key) => sum + p.weights[key] * factors[key], 0));
  const category: Category = !assessed ? 'unassessed'
    : topic.state === 'Needs attention' || topic.state === 'Developing' ? 'weak'
    : revision >= 1 ? 'review-due'
    : topic.state === 'Strong' && topic.confidence !== 'Strong evidence' ? 'limited-evidence'
    : topic.state === 'Strong' ? 'secure' : 'progressing';
  return { topicId: topic.id, subjectId: topic.subjectId, score, factors, category, dependents: open };
}

// Activity rules (initial educational rules, proportionate to the tools that exist). Order matters: the first
// activities are kept when a short session cannot fit them all.
export function chooseActivities(topic: PlanTopic, category: Category, today: string, asPrerequisite: boolean): PlanActivity[] {
  const notesRecent = !!topic.notesReviewedAt && daysBetween(topic.notesReviewedAt.slice(0, 10), today) < plannerParams.notesRecentDays;
  if (asPrerequisite && (category === 'weak' || category === 'unassessed')) return ['notes', 'flashcards'];
  switch (category) {
    case 'unassessed': return notesRecent ? ['flashcards', 'quiz'] : ['notes', 'quiz'];
    case 'weak': return topic.state === 'Needs attention' ? (notesRecent ? ['flashcards', 'quiz'] : ['notes', 'flashcards']) : ['flashcards', 'quiz'];
    case 'progressing': return ['quiz'];
    case 'limited-evidence': return ['quiz'];
    case 'review-due': return topic.state === 'Strong' ? ['flashcards'] : ['flashcards', 'quiz'];
    case 'secure': return ['flashcards'];
  }
}

function fitActivities(activities: PlanActivity[], minutes: number) {
  const kept: PlanActivity[] = [];
  let used = 0;
  for (const activity of activities) {
    const cost = plannerParams.activityMinutes[activity];
    if (kept.length && used + cost > minutes) break;
    kept.push(activity); used += cost;
  }
  return kept;
}

// Student-facing reasons, from the factor that contributed most. No scores or weights are shown.
function explain(topic: PlanTopic, priority: TopicPriority, subject: PlanSubject | undefined, today: string, supports: string | undefined, titles: Map<string, string>, missed: string | undefined, date: string) {
  const w = plannerParams.weights;
  const parts: { key: Factor; value: number }[] = (Object.keys(w) as Factor[]).map(key => ({ key, value: w[key] * priority.factors[key] }));
  parts.sort((a, b) => b.value - a.value || a.key.localeCompare(b.key));
  // Exam wording counts from the session's own day.
  const examDays = subject?.examDate ? daysBetween(date, subject.examDate) : null;
  const sentence = (key: Factor) => {
    switch (key) {
      case 'mastery': return priority.category === 'unassessed' ? 'You haven’t been assessed on this topic yet, so start with an introduction.' : priority.category === 'weak' ? 'Your assessment results show this topic needs more work.' : 'Your results suggest there is still room to improve.';
      case 'exam': return examDays === 0 ? `Your ${subject!.name} exam is today.` : `Your ${subject!.name} exam is ${examDays === 1 ? 'tomorrow' : `in ${examDays} days`} (${longDate(subject!.examDate!)}).`;
      case 'evidence': return priority.category === 'unassessed' ? 'A short quiz will show how well you know it.' : topic.state === 'Strong' ? 'Your results are strong, but a few more questions will confirm them.' : 'More assessment evidence is needed.';
      case 'revision': return 'This topic is due for another review.';
      case 'prerequisite': return `This topic supports ${priority.dependents.slice(0, 2).map(id => titles.get(id)).filter(Boolean).join(' and ')} in your knowledge map.`;
    }
  };
  // For an unassessed topic, its unknown mastery and missing evidence are one reason, said once.
  const unassessed = priority.category === 'unassessed';
  const merged = (key: Factor) => unassessed && (key === 'mastery' || key === 'evidence');
  const lead = parts[0].key;
  const reason = supports ? `This topic supports ${supports}, so it comes first.`
    : merged(lead) ? 'You haven’t been assessed on this topic yet, so start with an introduction and a short quiz.' : sentence(lead);
  const extra = parts.filter(part => part.key !== (supports ? undefined : lead) && part.value >= 0.05 && !(part.key === 'prerequisite' && supports) && !(merged(part.key) && (merged(lead) || supports)))
    .slice(0, 2).map(part => merged(part.key) ? 'You haven’t been assessed on this topic yet.' : sentence(part.key));
  if (missed) extra.push(`It was planned for ${longDate(missed)} but missed, so it has been rescheduled.`);
  if (topic.pending > 0) extra.push('Some written answers are still waiting for marking, so the estimate may change.');
  return { reason, detail: [...new Set(extra)].filter(text => text !== reason).join(' ') };
}

export function buildPlan(input: PlanInput): PlanResult {
  const p = plannerParams;
  const start = input.today;
  const end = addDays(start, p.horizonDays - 1);
  const subjects = new Map(input.subjects.map(subject => [subject.id, subject]));
  const topicsById = new Map(input.topics.map(topic => [topic.id, topic]));
  const titles = new Map(input.topics.map(topic => [topic.id, topic.title]));
  const dependents = dependentsOf(input.edges.filter(edge => topicsById.has(edge.source) && topicsById.has(edge.target)));
  const prerequisites = new Map<string, string[]>();
  for (const edge of input.edges) if (topicsById.has(edge.source) && topicsById.has(edge.target)) prerequisites.set(edge.target, [...(prerequisites.get(edge.target) ?? []), edge.source].sort());
  const priorities = input.topics.map(topic => topicPriority(topic, subjects.get(topic.subjectId), start, dependents.get(topic.id) ?? [], topicsById));
  const priorityOf = new Map(priorities.map(item => [item.topicId, item]));
  const studyable = (topic: PlanTopic) => topic.resources.sources > 0 || topic.resources.notes || topic.resources.flashcards || topic.resources.quizzes > 0;
  // Subjects whose next exam is past are treated as having none; topics are not scheduled after their exam day.
  const lastDay = (topic: PlanTopic) => { const exam = subjects.get(topic.subjectId)?.examDate; return exam && exam >= start ? exam : end; };

  // Capacity: the routine's minutes for each day, capped by the weekly limit per calendar week, minus fixed sessions
  // (completed, in progress or moved by the student). Skipped and missed sessions use no time.
  const total = input.availability.weekday_minutes.reduce((sum, value) => sum + value, 0);
  const weekly = input.availability.weekly_limit > 0 ? input.availability.weekly_limit : total || 0;
  const weekUsed = new Map<string, number>();
  const counts = (session: FixedSession) => session.status === 'completed' || session.status === 'in_progress' || (session.status === 'planned' && session.pinned);
  for (const session of input.fixed) if (counts(session) && weekKey(session.date) === weekKey(start) && session.date < start) weekUsed.set(weekKey(session.date), (weekUsed.get(weekKey(session.date)) ?? 0) + session.minutes);
  const days: DayCapacity[] = [];
  for (let offset = 0; offset < p.horizonDays; offset++) {
    const date = addDays(start, offset);
    const fixed = input.fixed.filter(session => session.date === date && counts(session)).reduce((sum, session) => sum + session.minutes, 0);
    days.push({ date, available: input.availability.weekday_minutes[weekdayIndex(date)] ?? 0, fixed, planned: 0 });
    weekUsed.set(weekKey(date), (weekUsed.get(weekKey(date)) ?? 0) + fixed);
  }

  // Topics already covered in the horizon by a session the student owns (in progress or moved) are not re-added.
  const held = new Set(input.fixed.filter(session => session.status === 'in_progress' || (session.status === 'planned' && session.pinned && session.date >= start)).map(session => session.topicId));
  const subjectSessions = new Map<string, number>();
  for (const session of input.fixed) if (session.date >= start && counts(session)) subjectSessions.set(session.subjectId, (subjectSessions.get(session.subjectId) ?? 0) + 1);
  // Sessions the student already completed, started, skipped or moved count as placed on their day, so the same
  // topic is not planned again that day or within the repeat gap. Missed sessions are rescheduled normally.
  const placed = new Map<string, string[]>();
  for (const session of input.fixed) {
    if (session.status === 'missed' || daysBetween(session.date, start) >= p.repeatGapDays) continue;
    placed.set(session.topicId, [...(placed.get(session.topicId) ?? []), session.date]);
  }
  const sessions: PlannedSession[] = [];
  const sessionLength = Math.max(p.minimumSessionMinutes, input.availability.session_minutes || 25);

  // Spreading: each wanted session has a deadline (the topic's exam day, else the horizon end). A day's target is the
  // sum of the wanted minutes divided by the study days left before each deadline, rounded up to whole sessions,
  // so work is spread across the week instead of crammed into day one, while near exams still pull work forward.
  const wantsTwice = (topic: PlanTopic) => ['weak', 'review-due'].includes(priorityOf.get(topic.id)!.category);
  const wanted = new Map(input.topics.filter(topic => !held.has(topic.id) && studyable(topic) && priorityOf.get(topic.id)!.score >= p.minimumPriority)
    .map(topic => [topic.id, wantsTwice(topic) ? 2 : 1]));
  const studyDay = (day: DayCapacity) => day.available - day.fixed >= p.minimumSessionMinutes;
  const studyDaysFrom = (date: string, last: string) => days.filter(day => day.date >= date && day.date <= last && studyDay(day)).length;
  const dayTarget = (date: string) => {
    let rate = 0;
    for (const [id, count] of wanted) {
      if (count <= 0) continue;
      const left = studyDaysFrom(date, lastDay(topicsById.get(id)!));
      if (left > 0) rate += count * sessionLength / left;
    }
    return Math.ceil(rate / sessionLength - 1e-9) * sessionLength;
  };
  const missedOn = (topic: string) => input.fixed.filter(session => session.topicId === topic && session.status === 'missed' && daysBetween(session.date, start) <= 7).map(session => session.date).sort().at(-1);

  const eligible = (topic: PlanTopic, date: string) => {
    if (held.has(topic.id) || !studyable(topic) || date > lastDay(topic)) return false;
    const previous = placed.get(topic.id) ?? [];
    if (previous.length >= p.maxSessionsPerTopic) return false;
    return previous.every(day => Math.abs(daysBetween(day, date)) >= p.repeatGapDays);
  };
  const effective = (topic: PlanTopic) => {
    const base = priorityOf.get(topic.id)!.score;
    return base * p.subjectDecay ** (subjectSessions.get(topic.subjectId) ?? 0) * ((placed.get(topic.id)?.length ?? 0) ? p.repeatFactor : 1);
  };
  // Deterministic order for equal values: earlier exam, subject name, topic order, then id.
  const compare = (a: PlanTopic, b: PlanTopic) => effective(b) - effective(a) || priorityOf.get(b.id)!.score - priorityOf.get(a.id)!.score
    || (lastDay(a)).localeCompare(lastDay(b)) || (subjects.get(a.subjectId)?.name ?? '').localeCompare(subjects.get(b.subjectId)?.name ?? '')
    || a.order - b.order || a.id.localeCompare(b.id);

  for (const day of days) {
    let remaining = Math.min(Math.max(0, day.available - day.fixed), dayTarget(day.date));
    const week = weekKey(day.date);
    for (;;) {
      const weekLeft = Math.max(0, weekly - (weekUsed.get(week) ?? 0));
      const minutes = Math.min(sessionLength, remaining, weekLeft);
      if (minutes < p.minimumSessionMinutes) break;
      const candidates = input.topics.filter(topic => eligible(topic, day.date) && effective(topic) >= p.minimumPriority).sort(compare);
      if (!candidates.length) break;
      let pick = candidates[0];
      let supports: string | undefined;
      // A weak or unassessed prerequisite that is not yet planned comes first, if it can be studied today. It never
      // blocks the dependent topic: if it cannot be placed, the dependent is planned as usual.
      const seen = new Set<string>([pick.id]);
      for (;;) {
        const before = (prerequisites.get(pick.id) ?? []).map(id => topicsById.get(id)!).filter(topic => !seen.has(topic.id) && !secure(topic) && !placed.has(topic.id) && eligible(topic, day.date))
          .sort(compare)[0];
        if (!before) break;
        seen.add(before.id);
        supports = pick.title;
        pick = before;
      }
      const priority = priorityOf.get(pick.id)!;
      const activities = fitActivities(chooseActivities(pick, priority.category, start, !!supports), minutes);
      const { reason, detail } = explain(pick, priority, subjects.get(pick.subjectId), start, supports, titles, placed.has(pick.id) ? undefined : missedOn(pick.id), day.date);
      wanted.set(pick.id, (wanted.get(pick.id) ?? 1) - 1);
      sessions.push({ key: `${pick.id}:${day.date}`, subjectId: pick.subjectId, topicId: pick.id, date: day.date, minutes, activities, reason, detail, priority: priority.score, ...(supports ? { supports } : {}) });
      placed.set(pick.id, [...(placed.get(pick.id) ?? []), day.date]);
      subjectSessions.set(pick.subjectId, (subjectSessions.get(pick.subjectId) ?? 0) + 1);
      remaining -= minutes; day.planned += minutes;
      weekUsed.set(week, (weekUsed.get(week) ?? 0) + minutes);
    }
  }

  // Honest warnings instead of silently overbooking or pretending every topic fits.
  const warnings: string[] = [];
  if (!days.some(day => day.available > 0)) warnings.push('You have no study time set for the next 7 days. Update your study routine to get a plan.');
  for (const day of days) if (day.fixed > day.available) warnings.push(`Your sessions on ${longDate(day.date)} add up to ${day.fixed} minutes, more than the ${day.available} you set for that day.`);
  for (const subject of input.subjects) {
    if (!subject.examDate || subject.examDate < start || daysBetween(start, subject.examDate) > p.horizonDays * 2) continue;
    const needed = input.topics.filter(topic => topic.subjectId === subject.id && studyable(topic) && !secure(topic));
    const covered = new Set([...sessions, ...input.fixed.filter(session => session.date >= start && counts(session))].filter(session => session.subjectId === subject.id && session.date <= subject.examDate!).map(session => session.topicId));
    const missing = needed.filter(topic => !covered.has(topic.id)).length;
    if (missing > 0) warnings.push(`${missing} of ${needed.length} ${subject.name} ${needed.length === 1 ? 'topic' : 'topics'} won’t get a session before your exam on ${longDate(subject.examDate)} with your current study time.`);
  }
  const unstudyable = input.topics.filter(topic => !studyable(topic)).length;
  if (unstudyable) warnings.push(`${unstudyable} ${unstudyable === 1 ? 'topic has' : 'topics have'} no learning material yet, so ${unstudyable === 1 ? 'it isn’t' : 'they aren’t'} scheduled. Add material in Subjects to include ${unstudyable === 1 ? 'it' : 'them'}.`);
  return { version: p.version, start, end, sessions, days, priorities, warnings };
}

// Which sessions to show and open first; shared by Home, Calendar and Guided Study so they always agree.
export type SessionView = { id: string; subjectId: string; topicId: string; date: string; minutes: number; activities: PlanActivity[]; done: PlanActivity[]; status: FixedSession['status']; pinned: boolean; reason: string; detail: string };
export function nextSession<T extends SessionView>(sessions: T[], today: string, subject?: string): T | undefined {
  const pool = sessions.filter(session => !subject || session.subjectId === subject);
  const order = (a: T, b: T) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id);
  return pool.filter(session => session.status === 'in_progress' && session.date <= today).sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id))[0]
    ?? pool.filter(session => session.status === 'planned' && session.date === today).sort(order)[0]
    ?? pool.filter(session => session.status === 'planned' && session.date > today).sort(order)[0];
}
