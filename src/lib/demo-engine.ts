import { addDays, dateKey, demoDay, fromKey, initial, subjectExams, type Demo, type Task } from './demo';
import { seedGraph, type SubjectGraph } from './graph';
import type { Activity } from './learning';
import { learningResource, taskResource, type LearningResource } from './resources';
import { combineResources } from './study/combined';
import { attemptQuestions, demoQuestionBank } from './quiz-bank';
import { isWritten, maxMarks, objectiveMarks, parts } from './assessment';
import { demoRoutine } from './demo-routine';
import { subjectSummary, topicMastery, type Evidence, type TopicMastery } from './mastery/engine';
import { buildPlan, type FixedSession, type PlanActivity, type PlanInput } from './planner/engine';

// The demo runs the same deterministic mastery engine and adaptive planner as the personal workspace. Its evidence
// is (a) a small labelled sample history of marked answers behind the sample mastery, and (b) every quiz and
// diagnostic the visitor submits in this browser. Everything happens on the fixed sample day, so the demo never goes
// stale whatever the real date. No inference is used. Written answers are self-assessed with the demo's labelled
// simulated marking: they receive feedback but are not mastery evidence, because a self-assessment is not an
// external evaluation. Only automatically marked parts count, exactly as rule-marked answers do in personal workspaces.

const at = (day: string, minutes = 0) => new Date(Date.parse(`${day}T09:00:00Z`) + minutes * 60_000).toISOString();
const shift = (days: number) => dateKey(addDays(fromKey(demoDay), days));
export const demoNow = new Date(`${demoDay}T20:00:00Z`);

// Sample history: two earlier practice quizzes per assessed sample topic, aimed at the seeded sample mastery.
const sampleSeeds = new Map(initial.subjects.flatMap(subject => seedGraph(subject).topics.map(topic => [topic.id, topic.mastery] as const)));
function sampleEvidence(topicId: string): Evidence[] {
  const target = sampleSeeds.get(topicId);
  if (target === null || target === undefined) return [];
  return [[16, Math.max(0, target - 12)], [6, target]].flatMap(([daysAgo, percent], quiz) => Array.from({ length: 4 }, (_, index) => ({
    topicId, questionId: `sample-${topicId}-${quiz}-${index}`, part: 'main', attemptId: `sample-${topicId}-${quiz}`, assessmentId: `sample-${topicId}-${quiz}`,
    submittedAt: at(shift(-daysAgo)), markedAt: at(shift(-daysAgo)), earned: Math.round(percent * 4 / 100), max: 4, markedBy: 'rule' as const,
    difficulty: 'Medium', skill: null, type: 'multiple-choice', prompt: 'Sample question', mode: 'practice' as const,
  })));
}

// The learning resource behind a progress entry: a planned task, a Free study topic (or combined topics) or a diagnostic.
export function progressResource(demo: Pick<Demo, 'tasks'>, key: string): LearningResource | undefined {
  const task = demo.tasks.find(item => item.id === key);
  if (task) return taskResource(task);
  const [scope, subjectId, topicId] = key.split(':');
  if (scope === 'diagnostic') { const anchor = demoQuestionBank.find(question => question.subjectId === subjectId); return anchor && learningResource(anchor.subjectId, anchor.topicId); }
  if (scope !== 'free' || !topicId) return undefined;
  return topicId.includes('+')
    ? combineResources(topicId.split('+').flatMap(id => { const own = learningResource(subjectId, id); return own ? [{ title: id, resource: own }] : []; }))
    : learningResource(subjectId, topicId);
}

// Automatically marked parts of attempts submitted in this browser, one evidence row per question. Written parts
// (self-assessed in the demo) are left out of the estimate.
export function visitorEvidence(demo: Pick<Demo, 'tasks' | 'progress'>): Evidence[] {
  const evidence: Evidence[] = [];
  let order = 0;
  for (const [key, progress] of Object.entries(demo.progress)) {
    const resource = progressResource(demo, key);
    if (!resource) continue;
    for (const attempt of progress.attempts.filter(item => item.submitted)) {
      const attemptId = `${key}#${attempt.id}`;
      const submittedAt = at(demoDay, 60 + order++);
      for (const question of attemptQuestions(attempt, resource)) {
        const objective = parts(question).filter(part => !isWritten(part));
        const max = objective.reduce((sum, part) => sum + maxMarks(part), 0);
        if (max <= 0 || !question.topicId) continue;
        const earned = objective.reduce((sum, part) => sum + objectiveMarks(part, attempt.responses?.[part.id]), 0);
        evidence.push({
          topicId: question.topicId, questionId: question.id, part: 'main', attemptId, assessmentId: key, submittedAt, markedAt: submittedAt,
          earned, max, markedBy: 'rule',
          difficulty: question.difficulty, skill: null, type: question.type, prompt: question.prompt, mode: attempt.mode === 'Diagnostic' ? 'diagnostic' : 'practice',
        });
      }
    }
  }
  return evidence;
}

const graphFor = (demo: Pick<Demo, 'graphs'>, subject: Demo['subjects'][number]): SubjectGraph => demo.graphs[subject.id] ?? seedGraph(subject);

export function demoMasteryViews(demo: Pick<Demo, 'subjects' | 'graphs' | 'tasks' | 'progress'>): Record<string, TopicMastery> {
  const visitor = visitorEvidence(demo);
  const views: Record<string, TopicMastery> = {};
  for (const subject of demo.subjects) for (const topic of graphFor(demo, subject).topics) {
    views[topic.id] = topicMastery(topic.id, [...sampleEvidence(topic.id), ...visitor.filter(item => item.topicId === topic.id)], undefined, undefined, demoNow);
  }
  return views;
}

// Sample topics with a curated mixed-format quiz keep it whenever the planner schedules a quiz for them.
const quizPresets = new Map(initial.tasks.filter(task => task.topicId && task.quizPreset).map(task => [task.topicId!, task.quizPreset!]));
const planToDemo: Record<PlanActivity, Activity> = { notes: 'Notes', flashcards: 'Flashcards', quiz: 'Quiz' };
const typeFor = (plan: readonly Activity[]) => plan.includes('Quiz') ? 'Practice quiz' : plan.includes('Flashcards') ? 'Flashcards' : 'Review notes';

// A task the visitor has started, finished or moved is fixed: replanning keeps it and plans around it, as in the personal plan.
function started(demo: Pick<Demo, 'progress'>, task: Task) {
  const progress = demo.progress[task.id];
  return task.done || !!progress && (progress.notesReviewed || Object.keys(progress.cardRatings).length > 0 || progress.attempts.some(attempt => attempt.submitted || Object.keys(attempt.responses ?? {}).length > 0));
}

// Re-derives mastery and the plan from the demo's evidence. Pure and deterministic, so the server render and the
// browser agree, and repeated calls with the same state return the same plan.
export function syncDemo(demo: Demo): Demo {
  const views = demoMasteryViews(demo);
  const graphs: Record<string, SubjectGraph> = { ...demo.graphs };
  const subjects = demo.subjects.map(subject => {
    const graph = graphFor(demo, subject);
    graphs[subject.id] = { ...graph, topics: graph.topics.map(topic => ({ ...topic, mastery: views[topic.id]?.mastery ?? null })) };
    return { ...subject, mastery: subjectSummary(graph.topics.map(topic => views[topic.id]).filter(Boolean)).mastery };
  });

  const recall = new Map<string, PlanInput['topics'][number]['recall']>();
  const notesReviewed = new Set<string>();
  for (const [key, progress] of Object.entries(demo.progress)) {
    const resource = progressResource(demo, key);
    if (!resource) continue;
    if (progress.notesReviewed) notesReviewed.add(resource.topicId);
    const counts = recall.get(resource.topicId) ?? { again: 0, hard: 0, good: 0, easy: 0 };
    for (const rating of Object.values(progress.cardRatings)) counts[rating.toLowerCase() as keyof typeof counts]++;
    recall.set(resource.topicId, counts);
  }
  const fixedTasks = demo.tasks.filter(task => task.topicId && (started(demo, task) || task.pinned));
  const fixed: FixedSession[] = fixedTasks.map(task => ({ id: task.id, subjectId: task.subject, topicId: task.topicId!, date: task.date, minutes: task.minutes,
    status: task.done ? 'completed' : started(demo, task) ? 'in_progress' : 'planned', pinned: !!task.pinned }));
  const topics = subjects.flatMap(subject => graphs[subject.id].topics.map(topic => ({ subject, topic })));
  const input: PlanInput = {
    today: demoDay, fixed, availability: demoRoutine(demo),
    subjects: subjects.map(subject => ({ id: subject.id, name: subject.name, examDate: subjectExams(subject).map(exam => exam.date).filter(date => date >= demoDay).sort()[0] ?? null })),
    edges: subjects.flatMap(subject => graphs[subject.id].edges.filter(edge => edge.kind === 'prerequisite').map(edge => ({ source: edge.source, target: edge.target }))),
    topics: topics.map(({ subject, topic }, order) => {
      const view = views[topic.id];
      const resource = learningResource(subject.id, topic.id);
      return {
        id: topic.id, subjectId: subject.id, title: topic.title, order, state: view?.state ?? 'Unassessed', mastery: view?.mastery ?? null, confidence: view?.confidence ?? null,
        reviewDue: view?.reviewDue ?? null, pending: 0, recall: recall.get(topic.id) ?? { again: 0, hard: 0, good: 0, easy: 0 },
        resources: { notes: !!resource, flashcards: !!resource?.cards.length, quizzes: demoQuestionBank.some(question => question.topicId === topic.id) ? 1 : 0, sources: resource ? 1 : 0 },
        notesReviewedAt: notesReviewed.has(topic.id) ? at(demoDay) : null,
      };
    }),
  };
  const plan = buildPlan(input);
  const title = (id: string) => topics.find(item => item.topic.id === id)?.topic.title ?? 'Topic';
  const ids = new Set(fixedTasks.map(task => task.id));
  const planned: Task[] = plan.sessions.filter(session => !ids.has(session.key)).map(session => {
    const activityPlan = session.activities.map(activity => planToDemo[activity]);
    return { id: session.key, subject: session.subjectId, topicId: session.topicId, title: title(session.topicId), activityPlan, type: typeFor(activityPlan), quizPreset: activityPlan.includes('Quiz') ? quizPresets.get(session.topicId) : undefined,
      minutes: session.minutes, date: session.date, done: false, reason: session.reason, detail: session.detail || undefined };
  });
  const tasks = [...fixedTasks, ...planned].sort((a, b) => a.date.localeCompare(b.date) || Number(a.done) - Number(b.done));
  return { ...demo, subjects, graphs, tasks };
}

