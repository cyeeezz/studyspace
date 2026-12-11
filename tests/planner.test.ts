import { describe, expect, it, vi } from 'vitest';
import { addDays, buildPlan, chooseActivities, nextSession, plannerParams, topicPriority, type SessionView } from '../src/lib/planner/engine';
import { input, scenarios, topic, TODAY, weekdays } from './fixtures/planner-scenarios';

vi.mock('server-only', () => ({}));
const priority = (value: ReturnType<typeof topic>, examDate: string | null = null, dependents: string[] = [], all = [value]) =>
  topicPriority(value, { id: value.subjectId, name: 'Biology', examDate }, TODAY, dependents, new Map(all.map(item => [item.id, item])));
const minutesOn = (plan: ReturnType<typeof buildPlan>, date: string) => plan.sessions.filter(session => session.date === date).reduce((sum, session) => sum + session.minutes, 0);

describe('topic priority', () => {
  it('weights the five factors as documented and stays within 0–1', () => {
    expect(Object.values(plannerParams.weights).reduce((a, b) => a + b, 0)).toBeCloseTo(1);
    const weak = priority(topic('t', 'bio', { state: 'Needs attention', mastery: 20, confidence: 'Moderate evidence' }));
    expect(weak.factors).toEqual({ mastery: 0.8, exam: 0, evidence: 0.33, revision: 0, prerequisite: 0 });
    expect(weak.score).toBeCloseTo(0.35 * 0.8 + 0.15 * 0.33, 3);
    expect(weak.category).toBe('weak');
  });

  it('never treats an unassessed topic as zero mastery', () => {
    const unassessed = priority(topic('u', 'bio'));
    expect(unassessed.factors.mastery).toBe(plannerParams.unassessedGap);
    expect(unassessed.factors.evidence).toBe(1);
    expect(unassessed.category).toBe('unassessed');
    const zero = priority(topic('z', 'bio', { state: 'Needs attention', mastery: 0, confidence: 'Moderate evidence' }));
    expect(zero.factors.mastery).toBe(1);
    expect(unassessed.score).toBeLessThan(zero.score + 0.15);
  });

  it('keeps high-but-thin evidence apart from secure topics', () => {
    const thin = priority(topic('a', 'bio', { state: 'Strong', mastery: 100, confidence: 'Limited evidence', reviewDue: '2027-01-30' }));
    const secure = priority(topic('b', 'bio', { state: 'Strong', mastery: 95, confidence: 'Strong evidence', reviewDue: '2027-01-30' }));
    expect(thin.category).toBe('limited-evidence');
    expect(secure.category).toBe('secure');
    expect(thin.score).toBeGreaterThan(secure.score);
    expect(chooseActivities(topic('a', 'bio', { state: 'Strong', mastery: 100, confidence: 'Limited evidence' }), 'limited-evidence', TODAY, false)).toEqual(['quiz']);
    expect(chooseActivities(topic('b', 'bio', { state: 'Strong', mastery: 95, confidence: 'Strong evidence' }), 'secure', TODAY, false)).toEqual(['flashcards']);
  });

  it('raises urgency as an exam approaches, ignores past exams, and treats exam day as most urgent', () => {
    const value = topic('t', 'bio', { state: 'Progressing', mastery: 70, confidence: 'Moderate evidence' });
    const far = priority(value, addDays(TODAY, 40)).factors.exam;
    const near = priority(value, addDays(TODAY, 10)).factors.exam;
    expect(near).toBeGreaterThan(far);
    expect(priority(value, TODAY).factors.exam).toBe(1);
    expect(priority(value, addDays(TODAY, -1)).factors.exam).toBe(0);
    expect(priority(value, null).factors.exam).toBe(0);
  });

  it('marks overdue reviews and weak self-rated recall as revision urgency, not mastery', () => {
    const overdue = priority(topic('t', 'bio', { state: 'Progressing', mastery: 70, confidence: 'Moderate evidence', reviewDue: addDays(TODAY, -2) }));
    expect(overdue.factors.revision).toBe(1);
    expect(overdue.category).toBe('review-due');
    const shaky = priority(topic('t', 'bio', { state: 'Strong', mastery: 90, confidence: 'Moderate evidence', reviewDue: '2027-02-01', recall: { again: 3, hard: 1, good: 1, easy: 0 } }));
    expect(shaky.factors.revision).toBe(plannerParams.recall.urgency);
    expect(shaky.factors.mastery).toBeCloseTo(0.1);
  });

  it('counts only insecure dependents for prerequisite importance', () => {
    const base = topic('base', 'bio');
    const open = topic('open', 'bio');
    const done = topic('done', 'bio', { state: 'Strong', mastery: 90, confidence: 'Strong evidence' });
    expect(priority(base, null, ['open', 'done'], [base, open, done]).factors.prerequisite).toBeCloseTo(1 / 3, 2);
  });
});

describe('plan allocation', () => {
  it('gives a new student without a diagnostic an introductory plan spread over the week', () => {
    const plan = buildPlan(scenarios[0].input);
    expect(plan.sessions.map(session => session.date)).toEqual([TODAY, addDays(TODAY, 1), addDays(TODAY, 2)]);
    expect(plan.sessions.every(session => session.activities.join() === 'notes,quiz')).toBe(true);
    expect(plan.sessions[0].reason).toMatch(/haven’t been assessed/);
  });

  it('respects daily capacity, the weekly cap and zero-availability days, and never overbooks', () => {
    const value = input({ availability: { weekday_minutes: [30, 0, 45, 0, 20, 0, 0], weekly_limit: 60, session_minutes: 25 }, subjects: [{ id: 'bio', name: 'Biology', examDate: null }],
      topics: ['a', 'b', 'c', 'd', 'e'].map(id => topic(id, 'bio', { state: 'Needs attention', mastery: 10, confidence: 'Moderate evidence' })) });
    const plan = buildPlan(value);
    for (const day of plan.days) expect(minutesOn(plan, day.date)).toBeLessThanOrEqual(day.available);
    expect(minutesOn(plan, addDays(TODAY, 1))).toBe(0);
    const thisWeek = plan.sessions.filter(session => session.date <= addDays(TODAY, 6)).reduce((sum, session) => sum + session.minutes, 0);
    expect(thisWeek).toBeLessThanOrEqual(60);
  });

  it('uses the preferred session length and shortens a session only to fit a short slot', () => {
    const plan = buildPlan(input({ availability: { weekday_minutes: weekdays(35), weekly_limit: 0, session_minutes: 20 }, subjects: [{ id: 'bio', name: 'Biology', examDate: addDays(TODAY, 2) }],
      topics: ['a', 'b', 'c', 'd'].map(id => topic(id, 'bio')) }));
    expect(plan.sessions.every(session => session.minutes === 20 || session.minutes === 15)).toBe(true);
    expect(plan.sessions.some(session => session.minutes === 15)).toBe(true);
    // Activities are trimmed to the time available.
    expect(plan.sessions.filter(session => session.minutes === 15).every(session => session.activities.length === 1)).toBe(true);
  });

  it('plans nothing after a subject’s exam, plans on exam day itself, and ignores past exams', () => {
    const plan = buildPlan(input({ subjects: [{ id: 'bio', name: 'Biology', examDate: TODAY }, { id: 'old', name: 'Old', examDate: addDays(TODAY, -3) }],
      topics: [topic('a', 'bio'), topic('b', 'bio'), topic('c', 'old')] }));
    expect(plan.sessions.filter(session => session.subjectId === 'bio').every(session => session.date === TODAY)).toBe(true);
    expect(plan.sessions.find(session => session.subjectId === 'bio')?.reason).toBe('Your Biology exam is today.');
    expect(plan.sessions.some(session => session.subjectId === 'old')).toBe(true);
  });

  it('warns honestly when there is not enough time before an exam', () => {
    const plan = buildPlan(scenarios[2].input);
    expect(plan.warnings.some(text => /won’t get a session before your exam/.test(text))).toBe(true);
    expect(buildPlan(input({ availability: { weekday_minutes: weekdays(0), weekly_limit: 0, session_minutes: 25 }, subjects: [{ id: 'bio', name: 'Biology', examDate: null }], topics: [topic('a', 'bio')] })).warnings[0]).toMatch(/no study time/);
  });

  it('stops one urgent subject from starving the others, including subjects without exams', () => {
    const plan = buildPlan(scenarios[1].input);
    const subjects = new Set(plan.sessions.map(session => session.subjectId));
    expect([...subjects].sort()).toEqual(['bio', 'history', 'maths']);
    expect(plan.sessions[0].subjectId).toBe('bio');
  });

  it('puts a weak prerequisite first without blocking its dependent, and ignores related links', () => {
    const plan = buildPlan(scenarios[3].input);
    expect(plan.sessions[0].topicId).toBe('cells');
    expect(plan.sessions[0].reason).toBe('This topic supports Respiration, so it comes first.');
    expect(plan.sessions[0].activities).toEqual(['notes', 'flashcards']);
    expect(plan.sessions.some(session => session.topicId === 'resp')).toBe(true);
    // Disconnected topics and an empty map plan normally; a cyclic edge list cannot loop forever.
    const looped = buildPlan({ ...scenarios[3].input, edges: [{ source: 'cells', target: 'resp' }, { source: 'resp', target: 'cells' }] });
    expect(looped.sessions.length).toBeGreaterThan(0);
  });

  it('adds a confirming quiz for a high score with thin evidence and leaves secure topics for review', () => {
    const plan = buildPlan(scenarios[4].input);
    expect(plan.sessions.map(session => `${session.topicId}:${session.activities}`)).toEqual(['dna:quiz']);
  });

  it('keeps completed, in-progress and moved sessions, counts their time, and does not duplicate their topics', () => {
    const plan = buildPlan(input({ subjects: [{ id: 'bio', name: 'Biology', examDate: null }], topics: [topic('a', 'bio'), topic('b', 'bio'), topic('c', 'bio')],
      availability: { weekday_minutes: weekdays(50), weekly_limit: 0, session_minutes: 25 },
      fixed: [
        { id: 'f1', subjectId: 'bio', topicId: 'a', date: TODAY, minutes: 25, status: 'in_progress', pinned: false },
        { id: 'f2', subjectId: 'bio', topicId: 'b', date: addDays(TODAY, 1), minutes: 50, status: 'planned', pinned: true },
      ] }));
    expect(plan.sessions.some(session => session.topicId === 'a' || session.topicId === 'b')).toBe(false);
    expect(minutesOn(plan, TODAY)).toBeLessThanOrEqual(25);
    expect(minutesOn(plan, addDays(TODAY, 1))).toBe(0);
  });

  it('does not plan a topic again on the day it was completed or skipped', () => {
    const value = input({ subjects: [{ id: 'bio', name: 'Biology', examDate: null }], topics: [topic('a', 'bio'), topic('b', 'bio')], availability: { weekday_minutes: weekdays(120, 120), weekly_limit: 0, session_minutes: 25 },
      fixed: [{ id: 'f1', subjectId: 'bio', topicId: 'a', date: TODAY, minutes: 25, status: 'completed', pinned: false }, { id: 'f2', subjectId: 'bio', topicId: 'b', date: TODAY, minutes: 25, status: 'skipped', pinned: false }] });
    const plan = buildPlan(value);
    expect(plan.sessions.filter(session => session.date === TODAY)).toEqual([]);
    expect(plan.sessions.every(session => session.date >= addDays(TODAY, plannerParams.repeatGapDays))).toBe(true);
  });

  it('reschedules a missed session by priority and capacity and says so', () => {
    const plan = buildPlan(scenarios[5].input);
    const cells = plan.sessions.find(session => session.topicId === 'cells')!;
    expect(cells.detail).toMatch(/missed, so it has been rescheduled/);
    expect(minutesOn(plan, TODAY)).toBeLessThanOrEqual(60);
  });

  it('adapts after new assessment evidence and after AI-assisted marking changes the estimate', () => {
    const before = buildPlan(scenarios[6].input);
    const after = buildPlan(scenarios[6].then!.input);
    expect(before.sessions[0]).toMatchObject({ topicId: 'cells', activities: ['notes', 'flashcards'] });
    expect(after.sessions.find(session => session.topicId === 'cells')?.activities).toEqual(['quiz']);
    expect(after.sessions[0].topicId).toBe('genes');
    // Pending written answers keep their uncertainty visible; once marked, the note goes.
    const pending = buildPlan(input({ subjects: [{ id: 'bio', name: 'Biology', examDate: null }], topics: [topic('w', 'bio', { state: 'Developing', mastery: 50, confidence: 'Limited evidence', pending: 2 })] }));
    expect(pending.sessions[0].detail).toMatch(/waiting for marking/);
    const marked = buildPlan(input({ subjects: [{ id: 'bio', name: 'Biology', examDate: null }], topics: [topic('w', 'bio', { state: 'Progressing', mastery: 68, confidence: 'Moderate evidence' })] }));
    expect(marked.sessions[0].detail).not.toMatch(/waiting for marking/);
    expect(marked.sessions[0].activities).toEqual(['quiz']);
  });

  it('shrinks the plan when study time is reduced', () => {
    const before = buildPlan(scenarios[7].input);
    const after = buildPlan(scenarios[7].then!.input);
    expect(after.sessions.length).toBeLessThan(before.sessions.length);
    expect(after.warnings.length).toBeGreaterThan(0);
  });

  it('skips topics without any learning material and says so', () => {
    const plan = buildPlan(input({ subjects: [{ id: 'bio', name: 'Biology', examDate: null }], topics: [topic('a', 'bio', { resources: { notes: false, flashcards: false, quizzes: 0, sources: 0 } }), topic('b', 'bio')] }));
    expect(plan.sessions.map(session => session.topicId)).toEqual(['b']);
    expect(plan.warnings.at(-1)).toMatch(/1 topic has no learning material/);
  });

  it('is deterministic for the same inputs, with stable keys', () => {
    const value = scenarios[1].input;
    expect(buildPlan(value)).toEqual(buildPlan(structuredClone(value)));
    expect(new Set(buildPlan(value).sessions.map(session => session.key)).size).toBe(buildPlan(value).sessions.length);
  });

  it('never shows weights or scores in student-facing text', () => {
    for (const scenario of scenarios) for (const session of buildPlan(scenario.input).sessions) {
      expect(`${session.reason} ${session.detail}`).not.toMatch(/\d\.\d|score|weight|priority/i);
    }
  });
});

describe('one plan for Home, Calendar and Guided Study', () => {
  const view = (id: string, date: string, status: SessionView['status'], subjectId = 'bio'): SessionView => ({ id, subjectId, topicId: id, date, minutes: 25, activities: ['quiz'], done: [], status, pinned: false, reason: 'r', detail: '' });
  it('resumes an unfinished session first, then today’s next planned session, then the next day', () => {
    const sessions = [view('b', TODAY, 'planned'), view('a', addDays(TODAY, -1), 'in_progress'), view('c', addDays(TODAY, 2), 'planned', 'maths')];
    expect(nextSession(sessions, TODAY)?.id).toBe('a');
    expect(nextSession(sessions.slice(0, 1).concat(sessions[2]), TODAY)?.id).toBe('b');
    expect(nextSession([sessions[2]], TODAY)?.id).toBe('c');
    expect(nextSession(sessions, TODAY, 'maths')?.id).toBe('c');
    expect(nextSession([view('d', TODAY, 'completed'), view('e', TODAY, 'skipped')], TODAY)).toBeUndefined();
  });
});
