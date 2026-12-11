import { subjectSummary, topicMastery, type Evidence } from './engine';

// Weekly snapshots of estimated mastery, replaying the unchanged engine on the evidence that existed at each cut-off
// (answers submitted by then, recency measured from then). No values are invented: a subject or week without marked
// answers has no estimate (null), which the chart shows as a gap, never as 0%.
export type SubjectPoint = { mastery: number | null; total: number; assessed: number };
export type TrendPoint = { at: string; subjects: Record<string, SubjectPoint> };

export function masteryTrend(topics: { id: string; subject_id: string }[], evidence: Evidence[], now: Date, weeks = 6): TrendPoint[] {
  if (!evidence.length) return [];
  const points: TrendPoint[] = [];
  for (let index = weeks - 1; index >= 0; index--) {
    const cutoff = new Date(now.getTime() - index * 7 * 86_400_000);
    const known = evidence.filter(item => item.submittedAt <= cutoff.toISOString());
    const views = topics.map(topic => ({ subject: topic.subject_id, view: topicMastery(topic.id, known, undefined, undefined, cutoff) }));
    const subjects: Record<string, SubjectPoint> = {};
    for (const subject of new Set(topics.map(topic => topic.subject_id))) {
      const own = views.filter(item => item.subject === subject).map(item => item.view);
      const assessed = own.filter(view => view.mastery !== null);
      subjects[subject] = { mastery: subjectSummary(own).mastery, total: assessed.reduce((sum, view) => sum + view.mastery!, 0), assessed: assessed.length };
    }
    points.push({ at: cutoff.toISOString(), subjects });
  }
  // Start the chart at the first week with any evidence.
  const first = points.findIndex(point => Object.values(point.subjects).some(subject => subject.assessed > 0));
  return first < 0 ? [] : points.slice(first);
}
