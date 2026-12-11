import { seedGraph } from './graph';
import { profileSample, type Demo } from './demo';
import { stateFor, type Confidence, type MasteryState, type SubjectSummary } from './mastery/engine';

// Sample evidence for the demo Profile's Estimated mastery card, in the same shape the personal Profile builds from
// marked answers. Subject and topic values are the demo's existing sample mastery (as on the demo Subjects page);
// unassessed sample subjects stay null and are shown as Not assessed. Clearly labelled as sample in the UI.
export function demoMastery(state: Pick<Demo, 'subjects' | 'graphs'>) {
  const subjects = state.subjects.map(subject => {
    const topics = (state.graphs[subject.id] ?? seedGraph(subject)).topics;
    const assessed = topics.filter(topic => topic.mastery !== null).length;
    const summary: SubjectSummary = { topics: topics.length, assessedTopics: subject.mastery === null ? 0 : assessed, mastery: subject.mastery,
      label: subject.mastery === null ? 'Not assessed' : `${subject.mastery}% estimated mastery · sample` };
    return { id: subject.id, name: subject.name, colour: subject.colour, summary, topics };
  });
  const rows = profileSample.mastery.map((point, index, all) => {
    const row: { label: string; overall: number | null } & Record<string, number | string | null> = { label: point.week, overall: point.value };
    for (const subject of subjects) row[subject.id] = subject.summary.mastery === null ? null : Math.max(0, subject.summary.mastery - (all.length - 1 - index) * 7);
    return row;
  });
  const topics = subjects.flatMap(subject => subject.topics.map((topic, index) => ({
    topicId: topic.id, subjectId: subject.id, title: topic.title, mastery: topic.mastery,
    state: (topic.mastery === null ? 'Unassessed' : stateFor(topic.mastery)) as MasteryState,
    confidence: (topic.mastery === null ? null : index === 0 ? 'Moderate evidence' : 'Limited evidence') as Confidence | null,
  })));
  const assessedTopics = topics.filter(topic => topic.mastery !== null).length;
  return { subjects, rows, topics, caption: `Sample trend · 41% to 62% over four weeks · ${assessedTopics} of ${topics.length} topics assessed · sample evidence` };
}
