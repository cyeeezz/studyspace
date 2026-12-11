import { seedGraph } from './graph';
import { profileSample, type Demo } from './demo';
import { demoMasteryViews } from './demo-engine';
import type { SubjectSummary } from './mastery/engine';

// The demo Profile's Estimated mastery card, in the same shape the personal Profile builds. Current values,
// states and evidence confidence come from the real mastery engine run on the demo's labelled sample evidence plus
// the visitor's own submitted quizzes. Earlier weeks of the trend are labelled sample history leading to today's
// estimate. Unassessed subjects stay null and are shown as Not assessed, never 0%.
export function demoMastery(state: Pick<Demo, 'subjects' | 'graphs' | 'tasks' | 'progress'>) {
  const views = demoMasteryViews(state);
  const subjects = state.subjects.map(subject => {
    const topics = (state.graphs[subject.id] ?? seedGraph(subject)).topics;
    const assessed = topics.filter(topic => views[topic.id]?.mastery !== null && views[topic.id]?.mastery !== undefined).length;
    const summary: SubjectSummary = { topics: topics.length, assessedTopics: assessed, mastery: subject.mastery,
      label: subject.mastery === null ? 'Not assessed' : `${subject.mastery}% estimated mastery · sample evidence` };
    return { id: subject.id, name: subject.name, colour: subject.colour, summary, topics };
  });
  const weeks = profileSample.mastery.length;
  const rows = profileSample.mastery.map((point, index) => {
    const row: { label: string; overall: number | null } & Record<string, number | string | null> = { label: index === weeks - 1 ? 'Today' : point.week, overall: null };
    const values: number[] = [];
    for (const subject of subjects) {
      const value = subject.summary.mastery === null ? null : Math.max(0, subject.summary.mastery - (weeks - 1 - index) * 6);
      row[subject.id] = value;
      if (value !== null) values.push(value);
    }
    row.overall = values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : null;
    return row;
  });
  const topics = subjects.flatMap(subject => subject.topics.map(topic => {
    const view = views[topic.id];
    return { topicId: topic.id, subjectId: subject.id, title: topic.title, mastery: view?.mastery ?? null, state: view?.state ?? 'Unassessed' as const, confidence: view?.confidence ?? null };
  }));
  const assessedTopics = topics.filter(topic => topic.mastery !== null).length;
  return { subjects, rows, topics, caption: `Sample trend ending at today's estimate · ${assessedTopics} of ${topics.length} topics assessed · sample evidence` };
}
