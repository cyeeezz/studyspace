// Deterministic topic mastery (Milestone 5A). Pure functions over evidence already stored for assessments, so results
// can be recomputed at any time and nothing can be counted twice. No AI is involved. All tunable values live in
// masteryParams; see docs/MASTERY.md for the rationale and limitations.

export const masteryParams = {
  version: 'mastery-v1',
  // Harder questions carry more weight. Unknown difficulty (older records) is neutral.
  difficultyWeight: { Easy: 1, Medium: 1.25, Hard: 1.5, unknown: 1 } as Record<string, number>,
  // AI-assisted marks count slightly less than deterministic marks because they are judgements.
  markingWeight: { rule: 1, ai: 0.85 } as Record<string, number>,
  // Each earlier attempt counts 0.6 times the next newer one, so improvement shows without erasing history.
  attemptDecay: 0.6,
  maxAttempts: 5,
  states: [
    { state: 'Strong', min: 80 }, { state: 'Progressing', min: 60 }, { state: 'Developing', min: 40 }, { state: 'Needs attention', min: 0 },
  ] as const,
  confidence: {
    moderate: { questions: 3 },
    strong: { questions: 6, assessments: 2, skills: 3 },
    // Evidence older than this lowers confidence by one level; a large swing between the two latest attempts caps it.
    staleDays: 90,
    inconsistentPoints: 40,
  },
  // Days after the latest assessment before a review is suggested, by state. An indicator for the planner, not a decay model.
  reviewDays: { 'Needs attention': 3, Developing: 7, Progressing: 14, Strong: 30 } as Record<string, number>,
  // A parent topic's subtopics are aggregated only when at least this share of them is assessed.
  parentCoverage: 0.5,
};

export type MasteryState = 'Unassessed' | 'Needs attention' | 'Developing' | 'Progressing' | 'Strong';
export type Confidence = 'Limited evidence' | 'Moderate evidence' | 'Strong evidence';

// One marked question part from a submitted attempt.
export type Evidence = {
  topicId: string; questionId: string; part: string; attemptId: string; assessmentId: string; submittedAt: string; markedAt: string | null;
  earned: number; max: number; markedBy: 'rule' | 'ai'; difficulty: string | null; skill: string | null; type: string; prompt: string; mode: 'practice' | 'diagnostic';
};
export type Engagement = { notesReviewed: number; flashcardSessions: number; recall: { again: number; hard: number; good: number; easy: number }; lastStudied: string | null };
export type Outstanding = { pending: number; unanswered: number };

export type TopicMastery = {
  topicId: string; version: string; state: MasteryState; mastery: number | null; confidence: Confidence | null;
  coverage: { questions: number; assessments: number; attempts: number; skills: string[]; types: string[]; marks: number; objectivesLinked: false };
  latest: { attemptId: string; assessmentId: string; at: string; earned: number; max: number; percent: number } | null;
  lastAssessed: string | null; reviewDue: string | null; reviewStatus: 'Needs first assessment' | 'Review due' | 'Up to date';
  revision: { prompt: string; earned: number; max: number }[];
  outstanding: Outstanding; engagement: Engagement; explanation: string;
};

const DAY = 86_400_000;
const round = (value: number) => Math.round(value);
export const stateFor = (mastery: number): MasteryState => masteryParams.states.find(item => mastery >= item.min)!.state;
const lower = (value: Confidence): Confidence => value === 'Strong evidence' ? 'Moderate evidence' : 'Limited evidence';
const date = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
export const emptyEngagement = (): Engagement => ({ notesReviewed: 0, flashcardSessions: 0, recall: { again: 0, hard: 0, good: 0, easy: 0 }, lastStudied: null });

function weight(item: Evidence) {
  return (masteryParams.difficultyWeight[item.difficulty ?? 'unknown'] ?? 1) * (masteryParams.markingWeight[item.markedBy] ?? 1);
}

const marksLabel = (marks: number) => `${marks} ${marks === 1 ? 'mark' : 'marks'} of marked answers`;

export function topicMastery(topicId: string, evidence: Evidence[], outstanding: Outstanding = { pending: 0, unanswered: 0 }, engagement: Engagement = emptyEngagement(), now = new Date()): TopicMastery {
  // De-duplicate by attempt, question and part, so the same marked answer can never count twice.
  const unique = [...new Map(evidence.filter(item => item.topicId === topicId && item.max > 0).map(item => [`${item.attemptId}:${item.questionId}:${item.part}`, item])).values()];
  const attempts = [...new Map(unique.map(item => [item.attemptId, { id: item.attemptId, assessmentId: item.assessmentId, at: item.submittedAt }])).values()]
    .sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id)).slice(0, masteryParams.maxAttempts);
  const base = {
    topicId, version: masteryParams.version, outstanding, engagement,
    coverage: { questions: 0, assessments: 0, attempts: 0, skills: [] as string[], types: [] as string[], marks: 0, objectivesLinked: false as const },
  };
  if (!attempts.length) {
    const studied = engagement.notesReviewed || engagement.flashcardSessions;
    return { ...base, state: 'Unassessed', mastery: null, confidence: null, latest: null, lastAssessed: null, reviewDue: null, reviewStatus: 'Needs first assessment', revision: [],
      explanation: outstanding.pending ? 'Written answers for this topic are awaiting marking, so there is no assessed evidence yet.'
        : studied ? 'Notes or flashcards have been studied, but no assessment has measured understanding yet.' : 'No assessment evidence yet.' };
  }
  let numerator = 0, denominator = 0;
  const sessions = attempts.map((attempt, rank) => {
    const items = unique.filter(item => item.attemptId === attempt.id);
    const possible = items.reduce((sum, item) => sum + weight(item) * item.max, 0);
    const gained = items.reduce((sum, item) => sum + weight(item) * item.earned, 0);
    const decay = masteryParams.attemptDecay ** rank;
    numerator += decay * gained; denominator += decay * possible;
    return { ...attempt, items, percent: possible ? gained / possible * 100 : 0, earned: items.reduce((sum, item) => sum + item.earned, 0), max: items.reduce((sum, item) => sum + item.max, 0) };
  });
  const mastery = Math.min(100, Math.max(0, round(numerator / denominator * 100)));
  const used = sessions.flatMap(session => session.items);
  const questions = new Set(used.map(item => item.questionId)).size;
  const assessments = new Set(sessions.map(session => session.assessmentId)).size;
  const skills = [...new Set(used.map(item => item.skill).filter((value): value is string => !!value))].sort();
  const types = [...new Set(used.map(item => item.type))].sort();
  const rules = masteryParams.confidence;
  let confidence: Confidence = questions >= rules.strong.questions && assessments >= rules.strong.assessments && skills.length >= rules.strong.skills ? 'Strong evidence'
    : questions >= rules.moderate.questions ? 'Moderate evidence' : 'Limited evidence';
  const latest = sessions[0];
  const ageDays = (now.getTime() - new Date(latest.at).getTime()) / DAY;
  if (ageDays > rules.staleDays) confidence = lower(confidence);
  if (sessions[1] && Math.abs(sessions[0].percent - sessions[1].percent) > rules.inconsistentPoints && confidence === 'Strong evidence') confidence = 'Moderate evidence';
  const state = stateFor(mastery);
  const reviewDue = new Date(new Date(latest.at).getTime() + masteryParams.reviewDays[state] * DAY).toISOString();
  // Revision areas come only from marked answers that lost marks in the latest attempt.
  const revision = latest.items.filter(item => item.earned < item.max).sort((a, b) => (a.earned / a.max) - (b.earned / b.max))
    .slice(0, 3).map(item => ({ prompt: item.prompt, earned: item.earned, max: item.max }));
  const parts = [`Based on ${marksLabel(used.reduce((sum, item) => sum + item.max, 0))} across ${questions} ${questions === 1 ? 'question' : 'questions'} from ${assessments} ${assessments === 1 ? 'assessment' : 'assessments'}`];
  parts.push(`latest attempt ${latest.earned}/${latest.max} on ${date(latest.at)}`);
  if (sessions.length > 1) parts.push('newer attempts count more than older ones');
  if (outstanding.pending) parts.push(`${outstanding.pending} written ${outstanding.pending === 1 ? 'mark is' : 'marks are'} still awaiting marking and not counted`);
  if (outstanding.unanswered) parts.push(`${outstanding.unanswered} unanswered ${outstanding.unanswered === 1 ? 'mark is' : 'marks are'} excluded`);
  return {
    ...base, state, mastery, confidence,
    coverage: { questions, assessments, attempts: sessions.length, skills, types, marks: used.reduce((sum, item) => sum + item.max, 0), objectivesLinked: false },
    // The displayed latest result is the plain share of marks; difficulty weighting applies only to the estimate.
    latest: { attemptId: latest.id, assessmentId: latest.assessmentId, at: latest.at, earned: latest.earned, max: latest.max, percent: latest.max ? round(latest.earned / latest.max * 100) : 0 },
    lastAssessed: latest.at, reviewDue, reviewStatus: now.getTime() >= new Date(reviewDue).getTime() ? 'Review due' : 'Up to date',
    revision, explanation: `${parts.join('; ')}.`,
  };
}

export type ParentSummary = { children: number; assessedChildren: number; mastery: number | null; note: string };
export type TopicMasteryDetail = TopicMastery & { parent?: ParentSummary | null; parentTitle?: string | null };
// A parent topic's subtopics are combined only when enough of them are assessed; unassessed ones are always reported.
export function parentSummary(children: TopicMastery[]): ParentSummary | null {
  if (!children.length) return null;
  const assessed = children.filter(child => child.mastery !== null);
  const enough = assessed.length >= Math.ceil(children.length * masteryParams.parentCoverage);
  return {
    children: children.length, assessedChildren: assessed.length,
    mastery: enough && assessed.length ? round(assessed.reduce((sum, child) => sum + child.mastery!, 0) / assessed.length) : null,
    note: `${assessed.length} of ${children.length} subtopics assessed${enough ? '' : ' · not enough for a combined estimate'}`,
  };
}

export type SubjectSummary = { topics: number; assessedTopics: number; mastery: number | null; label: string };
export function subjectSummary(topics: TopicMastery[]): SubjectSummary {
  const assessed = topics.filter(topic => topic.mastery !== null);
  const mastery = assessed.length ? round(assessed.reduce((sum, topic) => sum + topic.mastery!, 0) / assessed.length) : null;
  return { topics: topics.length, assessedTopics: assessed.length, mastery,
    label: mastery === null ? 'Not assessed' : `${mastery}% estimated mastery · ${assessed.length} of ${topics.length} topics assessed` };
}
