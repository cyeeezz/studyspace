import 'server-only';
import { masteryTrend, type TrendPoint } from './trend';

import type { SupabaseClient } from '@supabase/supabase-js';
import { emptyEngagement, masteryParams, parentSummary, subjectSummary, topicMastery, type Engagement, type Evidence, type ParentSummary, type SubjectSummary, type TopicMastery } from './engine';

export type TopicMasteryView = TopicMastery & { title: string; subjectId: string; parentId: string | null; parent: ParentSummary | null };
export type MasteryOverview = { version: string; computedAt: string; subjects: Record<string, SubjectSummary>; topics: Record<string, TopicMasteryView>;
  trend: TrendPoint[]; evidence: { answers: number; assessments: number } };

// Planner contract for Milestone 5B: one entry per topic, separating unassessed topics from weak ones.
export type PlannerTopic = {
  subjectId: string; topicId: string; title: string; state: TopicMastery['state']; mastery: number | null; confidence: TopicMastery['confidence'];
  coverage: TopicMastery['coverage']; lastAssessed: string | null; lastStudied: string | null; reviewDue: string | null; reviewStatus: TopicMastery['reviewStatus'];
  needsInitialAssessment: boolean; prerequisites: string[]; resources: { notes: boolean; flashcards: boolean; assessments: number };
};

type AttemptRow = { id: string; subject_id: string; assessment_id: string; submitted_at: string; mode: 'practice' | 'diagnostic' };
type AnswerRow = { attempt_id: string; question_id: string; part: string; topic_id: string | null; status: string; marks: number | string | null; max_marks: number; marked_by: 'rule' | 'ai' | null; marked_at: string | null; checked_at: string | null };
type QuestionRow = { id: string; difficulty: string | null; skill: string | null; type: string; prompt: string };

// Reads only: mastery is computed from stored evidence on each request, so it updates as soon as an attempt is
// submitted or marked, never double counts and never writes during page loads. Every query is limited to the owner.
export async function readMastery(client: SupabaseClient, owner: string, now = new Date()): Promise<MasteryOverview | null> {
  const [topics, attempts, sessions, reviews] = await Promise.all([
    client.from('topics').select('id,subject_id,title,parent_id').eq('owner_id', owner).returns<{ id: string; subject_id: string; title: string; parent_id: string | null }[]>(),
    client.from('assessment_attempts').select('id,subject_id,assessment_id,submitted_at,mode').eq('owner_id', owner).not('submitted_at', 'is', null).returns<AttemptRow[]>(),
    client.from('resource_sessions').select('topic_id,kind,completed_at').eq('owner_id', owner).not('completed_at', 'is', null).returns<{ topic_id: string; kind: string; completed_at: string }[]>(),
    client.from('card_reviews').select('topic_id,rating,reviewed_at').eq('owner_id', owner).returns<{ topic_id: string; rating: 'again' | 'hard' | 'good' | 'easy'; reviewed_at: string }[]>(),
  ]);
  // Before the assessment migrations are applied these tables do not exist; mastery then stays unassessed.
  if (topics.error) return null;
  const attemptRows = attempts.error ? [] : attempts.data;
  const attemptIds = attemptRows.map(row => row.id);
  const answers = attemptIds.length ? await client.from('assessment_answers').select('attempt_id,question_id,part,topic_id,status,marks,max_marks,marked_by,marked_at,checked_at')
    .eq('owner_id', owner).in('attempt_id', attemptIds).in('status', ['marked', 'pending', 'unanswered']).returns<AnswerRow[]>() : { data: [] as AnswerRow[], error: null };
  const answerRows = answers.error ? [] : answers.data;
  const questionIds = [...new Set(answerRows.map(row => row.question_id))];
  const questions = questionIds.length ? await client.from('assessment_questions').select('id,difficulty,skill,type,prompt').eq('owner_id', owner).in('id', questionIds).returns<QuestionRow[]>()
    : { data: [] as QuestionRow[], error: null };
  const questionMap = new Map((questions.error ? [] : questions.data).map(row => [row.id, row]));
  const attemptMap = new Map(attemptRows.map(row => [row.id, row]));

  const evidence: Evidence[] = [];
  const outstanding = new Map<string, { pending: number; unanswered: number }>();
  for (const row of answerRows) {
    const attempt = attemptMap.get(row.attempt_id);
    if (!row.topic_id || !attempt) continue;
    if (row.status === 'marked' && row.marks !== null) {
      const question = questionMap.get(row.question_id);
      evidence.push({
        topicId: row.topic_id, questionId: row.question_id, part: row.part, attemptId: row.attempt_id, assessmentId: attempt.assessment_id, submittedAt: attempt.submitted_at,
        markedAt: row.marked_at ?? row.checked_at, earned: Number(row.marks), max: row.max_marks, markedBy: row.marked_by === 'ai' ? 'ai' : 'rule',
        difficulty: question?.difficulty ?? null, skill: question?.skill ?? null, type: question?.type ?? 'unknown', prompt: question?.prompt ?? '', mode: attempt.mode,
      });
    } else {
      const entry = outstanding.get(row.topic_id) ?? { pending: 0, unanswered: 0 };
      if (row.status === 'pending') entry.pending += row.max_marks; else if (row.status === 'unanswered') entry.unanswered += row.max_marks;
      outstanding.set(row.topic_id, entry);
    }
  }
  const engagement = new Map<string, Engagement>();
  const touch = (topic: string, at: string) => {
    const entry = engagement.get(topic) ?? emptyEngagement();
    if (!entry.lastStudied || at > entry.lastStudied) entry.lastStudied = at;
    engagement.set(topic, entry);
    return entry;
  };
  for (const row of sessions.error ? [] : sessions.data) {
    const entry = touch(row.topic_id, row.completed_at);
    if (row.kind === 'notes') entry.notesReviewed++; else entry.flashcardSessions++;
  }
  for (const row of reviews.error ? [] : reviews.data) touch(row.topic_id, row.reviewed_at).recall[row.rating]++;

  const views: Record<string, TopicMasteryView> = {};
  for (const topic of topics.data) {
    views[topic.id] = { ...topicMastery(topic.id, evidence, outstanding.get(topic.id), engagement.get(topic.id), now), title: topic.title, subjectId: topic.subject_id, parentId: topic.parent_id, parent: null };
  }
  for (const topic of topics.data) views[topic.id].parent = parentSummary(topics.data.filter(child => child.parent_id === topic.id).map(child => views[child.id]));
  const subjects: Record<string, SubjectSummary> = {};
  for (const subject of new Set(topics.data.map(topic => topic.subject_id))) subjects[subject] = subjectSummary(Object.values(views).filter(view => view.subjectId === subject));
  return { version: masteryParams.version, computedAt: now.toISOString(), subjects, topics: views, trend: masteryTrend(topics.data, evidence, now),
    evidence: { answers: evidence.length, assessments: new Set(evidence.map(item => item.assessmentId)).size } };
}

export async function plannerTopics(client: SupabaseClient, owner: string, now = new Date()): Promise<PlannerTopic[]> {
  const [overview, edges, resources, links] = await Promise.all([
    readMastery(client, owner, now),
    client.from('topic_edges').select('source_id,target_id,kind').eq('owner_id', owner).eq('kind', 'prerequisite').returns<{ source_id: string; target_id: string }[]>(),
    client.from('resources').select('topic_id,kind').eq('owner_id', owner).returns<{ topic_id: string; kind: string }[]>(),
    client.from('assessment_topics').select('topic_id').eq('owner_id', owner).returns<{ topic_id: string }[]>(),
  ]);
  if (!overview) return [];
  return Object.values(overview.topics).map(view => ({
    subjectId: view.subjectId, topicId: view.topicId, title: view.title, state: view.state, mastery: view.mastery, confidence: view.confidence, coverage: view.coverage,
    lastAssessed: view.lastAssessed, lastStudied: view.engagement.lastStudied, reviewDue: view.reviewDue, reviewStatus: view.reviewStatus, needsInitialAssessment: view.mastery === null,
    prerequisites: (edges.error ? [] : edges.data).filter(edge => edge.target_id === view.topicId).map(edge => edge.source_id),
    resources: {
      notes: !resources.error && resources.data.some(row => row.topic_id === view.topicId && row.kind === 'notes'),
      flashcards: !resources.error && resources.data.some(row => row.topic_id === view.topicId && row.kind === 'flashcards'),
      assessments: links.error ? 0 : links.data.filter(row => row.topic_id === view.topicId).length,
    },
  }));
}
