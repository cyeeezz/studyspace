import { describe, expect, it, vi } from 'vitest';
import { demoDay, initial } from '../src/lib/demo';
import { demoMasteryViews, syncDemo, visitorEvidence } from '../src/lib/demo-engine';
import { applyProgress, blankProgress } from '../src/lib/learning';
import { learningResource } from '../src/lib/resources';
import { attemptQuestions, demoQuestionBank } from '../src/lib/quiz-bank';
import { isWritten, parts } from '../src/lib/assessment';

// The demo must never reach inference.
vi.mock('../src/lib/inference/server', () => { throw new Error('Inference imported by the demo'); });

const quiz = (state: ReturnType<typeof syncDemo>, subject: string, topic: string, correct: boolean) => {
  const questions = attemptQuestions({ id: 1, answers: {}, submitted: false }, learningResource(subject, topic)!);
  const responses = Object.fromEntries(questions.flatMap(question => parts(question).map(part =>
    [part.id, correct && 'correct' in part ? part.correct[0] : 'not-an-option'])));
  return syncDemo(applyProgress(state, `free:${subject}:${topic}`, () => ({ ...blankProgress, attempts: [{ id: 1, answers: {}, responses, submitted: true }] })));
};
const plan = (state: ReturnType<typeof syncDemo>) => state.tasks.map(task => `${task.date}:${task.topicId}`);

describe('demo uses the real mastery engine and adaptive planner', () => {
  const start = syncDemo(initial);

  it('builds a deterministic engine plan from the sample date with explained sessions', () => {
    expect(syncDemo(initial)).toEqual(start);
    expect(syncDemo(start)).toEqual(start);
    const planned = start.tasks.filter(task => !task.done);
    expect(planned.length).toBeGreaterThan(5);
    for (const task of planned) {
      expect(task.id).toBe(`${task.topicId}:${task.date}`);
      expect(task.date >= demoDay).toBe(true);
      expect(task.reason.length).toBeGreaterThan(10);
      expect(task.activityPlan!.length).toBeGreaterThan(0);
    }
    expect(start.tasks.some(task => task.date === demoDay && !task.done)).toBe(true);
  });

  it('derives mastery from evidence, keeping unassessed subjects null', () => {
    const views = demoMasteryViews(start);
    expect(start.graphs.biology.topics.map(topic => topic.mastery)).toEqual(start.graphs.biology.topics.map(topic => views[topic.id].mastery));
    expect(start.subjects.find(subject => subject.id === 'physics')!.mastery).toBeNull();
    expect(views['physics-1']).toMatchObject({ mastery: null, state: 'Unassessed' });
  });

  it('a submitted quiz updates mastery and the plan adapts', () => {
    const before = start.graphs.maths.topics.find(topic => topic.id === 'maths-3')!.mastery!;
    const poor = quiz(start, 'maths', 'maths-3', false);
    const strong = quiz(start, 'maths', 'maths-3', true);
    const after = (state: ReturnType<typeof syncDemo>) => state.graphs.maths.topics.find(topic => topic.id === 'maths-3')!.mastery!;
    expect(after(poor)).toBeLessThan(before);
    expect(after(strong)).toBeGreaterThan(before);
    expect(plan(poor)).not.toEqual(plan(strong));
    expect(visitorEvidence(poor).every(item => item.topicId === 'maths-3' && item.markedBy === 'rule')).toBe(true);
  });

  it('counts only automatically marked parts: self-assessed written answers give feedback but are not mastery evidence', () => {
    const resource = learningResource('maths', 'maths-2')!;
    const questions = demoQuestionBank.filter(question => question.topicId === 'maths-2');
    const written = questions.flatMap(question => parts(question)).filter(isWritten);
    expect(written.length).toBeGreaterThan(0);
    const responses = Object.fromEntries(written.map(part => [part.id, 'A full written answer.']));
    const selfAssessment = Object.fromEntries(written.map(part => [part.id, part.rubric.map(point => point.id)]));
    const state = syncDemo(applyProgress(start, 'free:maths:maths-2', () => ({ ...blankProgress, attempts: [{ id: 1, answers: {}, responses, selfAssessment, submitted: true,
      questionIds: questions.map(question => question.id) }] })));
    const evidence = visitorEvidence(state);
    expect(evidence.every(item => item.markedBy === 'rule')).toBe(true);
    expect(evidence.some(item => written.some(part => part.id === item.questionId))).toBe(false);
    expect(resource).toBeDefined();
  });

  it('keeps started and moved sessions while replanning around them', () => {
    const session = start.tasks.find(task => !task.done && task.date === demoDay)!;
    const moved = syncDemo({ ...start, tasks: start.tasks.map(task => task.id === session.id ? { ...task, date: '2026-12-13', pinned: true } : task) });
    expect(moved.tasks.find(task => task.id === session.id)).toMatchObject({ date: '2026-12-13', pinned: true });
    const begun = syncDemo(applyProgress(start, session.id, previous => ({ ...previous, notesReviewed: true })));
    expect(begun.tasks.some(task => task.id === session.id)).toBe(true);
  });
});
