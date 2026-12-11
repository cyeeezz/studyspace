import { describe, expect, it, vi } from 'vitest';
import { learningEvents, type ActivityEvent } from '../src/lib/activity/events';
import { activityAwards, levelFor, planBonuses, rewardFor, streaks, summarise, xpRewards } from '../src/lib/gamification/rules';
import { demoGamification } from '../src/lib/gamification/demo';
import { initial, profileSample } from '../src/lib/demo';
import { gamificationFixture } from './gamification-helpers';

vi.mock('server-only', () => ({}));
// Gamification never reaches the inference client.
vi.mock('../src/lib/inference/server', () => { throw new Error('Inference imported by gamification'); });

const event = (id: string, kind: ActivityEvent['kind'], at: string, extra: Partial<ActivityEvent> = {}): ActivityEvent =>
  ({ id, kind, at, subjectId: 's1', topicId: kind === 'Notes' || kind === 'Flashcards' ? 't1' : undefined, assessmentId: kind === 'Quiz' || kind === 'Diagnostic' ? 'a1' : undefined, ...extra });
const days = (...list: string[]) => new Set(list);

describe('XP awards', () => {
  it('awards the documented values for each completed activity', () => {
    const awards = activityAwards([
      event('n', 'Notes', '2026-12-01T09:00:00Z'), event('f', 'Flashcards', '2026-12-01T10:00:00Z', { completed: true }),
      event('q', 'Quiz', '2026-12-01T11:00:00Z'), event('d', 'Diagnostic', '2026-12-01T12:00:00Z', { assessmentId: 'a2' }),
    ], 'UTC');
    expect(Object.fromEntries(awards.map(award => [award.id, award.xp]))).toEqual({ n: 10, f: 15, q: 20, d: 30 });
  });

  it('gives no XP for an unfinished flashcard session, page visits or generation (which create no event)', () => {
    expect(activityAwards([event('f', 'Flashcards', '2026-12-01T10:00:00Z', { completed: false })], 'UTC')).toEqual([]);
    // Only sessions, ratings and submitted attempts become events; unsubmitted attempts and open notes do not.
    const events = learningEvents(
      [{ id: 'open', subject_id: 's1', topic_id: 't1', kind: 'notes', completed_at: null }],
      [], [{ id: 'draft', subject_id: 's1', assessment_id: 'a1', mode: 'practice', submitted_at: null }]);
    expect(events).toEqual([]);
  });

  it('prevents duplicates: one award per activity, topic or assessment and local day; repeats earn 0', () => {
    const awards = activityAwards([
      event('n1', 'Notes', '2026-12-01T09:00:00Z'), event('n2', 'Notes', '2026-12-01T18:00:00Z'), event('n3', 'Notes', '2026-12-01T19:00:00Z'),
      event('q1', 'Quiz', '2026-12-01T10:00:00Z'), event('q2', 'Quiz', '2026-12-01T10:30:00Z'),
      event('q3', 'Quiz', '2026-12-01T11:00:00Z', { assessmentId: 'other' }),
    ], 'UTC');
    expect(awards.filter(award => award.xp > 0).map(award => award.id)).toEqual(['n1', 'q1', 'q3']);
    expect(awards.find(award => award.id === 'n3')).toMatchObject({ xp: 0, repeat: true });
  });

  it('is idempotent on re-reading the same records (refreshes cannot farm XP)', () => {
    const events = [event('n1', 'Notes', '2026-12-01T09:00:00Z'), event('q1', 'Quiz', '2026-12-01T10:00:00Z')];
    const once = summarise(events, [], 'UTC', '2026-12-01');
    const twice = summarise([...events, ...events.map(item => ({ ...item }))], [], 'UTC', '2026-12-01');
    expect(once.xp).toBe(30);
    // A duplicated read (same ids) collapses through learningEvents in production; here the per-day key holds it.
    expect(twice.xp).toBe(30);
  });

  it('awards spaced repetition of the same topic on a later day', () => {
    const awards = activityAwards([event('n1', 'Notes', '2026-12-01T09:00:00Z'), event('n2', 'Notes', '2026-12-04T09:00:00Z')], 'UTC');
    expect(awards.map(award => award.xp)).toEqual([10, 10]);
  });

  it('counts a quiz once at submission; later AI marking adds nothing', () => {
    const submitted = learningEvents([], [], [{ id: 'att', subject_id: 's1', assessment_id: 'a1', mode: 'practice', submitted_at: '2026-12-01T10:00:00Z' }]);
    expect(activityAwards(submitted, 'UTC')).toHaveLength(1);
    expect(activityAwards(submitted, 'UTC')[0].xp).toBe(xpRewards.Quiz);
  });
});

describe('levels', () => {
  it('needs 100 × level XP for each next level', () => {
    expect(levelFor(0)).toMatchObject({ level: 1, levelStart: 0, nextLevel: 100, percent: 0 });
    expect(levelFor(99).level).toBe(1);
    expect(levelFor(100)).toMatchObject({ level: 2, levelStart: 100, nextLevel: 300 });
    expect(levelFor(299).level).toBe(2);
    expect(levelFor(300).level).toBe(3);
    expect(levelFor(640)).toMatchObject({ level: 4, levelStart: 600, nextLevel: 1000, percent: 10 });
  });
});

describe('streaks', () => {
  it('counts consecutive study days and keeps today open', () => {
    expect(streaks(days('2026-12-08', '2026-12-09', '2026-12-10'), '2026-12-10')).toMatchObject({ current: 3, longest: 3 });
    // Nothing yet today: the streak from yesterday is still current.
    expect(streaks(days('2026-12-08', '2026-12-09'), '2026-12-10').current).toBe(2);
    // A missed ordinary day breaks it.
    expect(streaks(days('2026-12-06', '2026-12-07', '2026-12-09'), '2026-12-10')).toMatchObject({ current: 1, longest: 2 });
  });

  it('treats routine rest days as neither breaking nor extending a streak', () => {
    const weekdaysOnly = [60, 60, 60, 60, 60, 0, 0];
    // Thu 3, Fri 4, (Sat 5, Sun 6 rest), Mon 7 December 2026.
    expect(streaks(days('2026-12-03', '2026-12-04', '2026-12-07'), '2026-12-07', weekdaysOnly).current).toBe(3);
    expect(streaks(days('2026-12-03', '2026-12-04', '2026-12-07'), '2026-12-07').current).toBe(1);
    // Studying on a rest day still counts.
    expect(streaks(days('2026-12-04', '2026-12-05', '2026-12-07'), '2026-12-07', weekdaysOnly).current).toBe(3);
    // A routine with no study days at all has no rest days.
    expect(streaks(days('2026-12-04', '2026-12-07'), '2026-12-07', [0, 0, 0, 0, 0, 0, 0]).current).toBe(1);
  });

  it('uses the student’s time zone for day boundaries', () => {
    // 23:30 UTC on 1 Dec is 07:30 on 2 Dec in Kuala Lumpur.
    const events = [event('a', 'Notes', '2026-12-01T10:00:00Z'), event('b', 'Notes', '2026-12-01T23:30:00Z', { topicId: 't2' })];
    expect(summarise(events, [], 'UTC', '2026-12-02').currentStreak).toBe(1);
    expect(summarise(events, [], 'Asia/Kuala_Lumpur', '2026-12-02').currentStreak).toBe(2);
    expect(summarise(events, [], 'Not/AZone', '2026-12-02').currentStreak).toBe(1);
  });

  it('ignores unfinished flashcard sessions for streaks', () => {
    const summary = summarise([event('f', 'Flashcards', '2026-12-02T09:00:00Z', { completed: false })], [], 'UTC', '2026-12-02');
    expect(summary).toMatchObject({ currentStreak: 0, xp: 0, studiedToday: false });
  });
});

describe('daily plan bonus', () => {
  const created = '2026-12-01T08:00:00Z';
  const session = (topic: string, activities: string[], status = 'completed', date = '2026-12-01', completedAt: string | null = '2026-12-01T20:00:00Z') =>
    ({ scheduled_date: date, status, completed_at: status === 'completed' ? completedAt : null, topic_id: topic, activities, created_at: created });
  const notes = (id: string, topic: string, at = '2026-12-01T09:00:00Z') => event(id, 'Notes', at, { topicId: topic });
  const quizTopics = new Map([['a1', new Set(['t2'])]]);
  const bonus = (rows: ReturnType<typeof session>[], events: ActivityEvent[]) => planBonuses(rows, events, quizTopics, 'UTC');

  it('awards 20 XP once when every planned activity is matched by genuine completions that day', () => {
    const rows = [session('t1', ['notes', 'flashcards']), session('t2', ['quiz'])];
    const events = [notes('n1', 't1'), event('f1', 'Flashcards', '2026-12-01T10:00:00Z', { completed: true }), event('q1', 'Quiz', '2026-12-01T11:00:00Z'), notes('n2', 't1', '2026-12-01T12:00:00Z')];
    expect(bonus(rows, events)).toEqual([{ id: 'plan:2026-12-01', kind: 'plan', day: '2026-12-01', xp: 20, repeat: false }]);
    // Duplicate rows for the day still produce a single bonus.
    expect(bonus([...rows, ...rows], events)).toHaveLength(1);
  });

  it('withholds it for partial, missed or late days', () => {
    expect(bonus([session('t1', ['notes']), session('t9', ['notes'], 'in_progress')], [notes('n1', 't1')])).toEqual([]);
    expect(bonus([session('t1', ['notes'], 'missed')], [])).toEqual([]);
    // Completed the next day: the activity earns its own XP, the bonus is not given.
    expect(bonus([session('t1', ['notes'])], [notes('n1', 't1', '2026-12-02T09:00:00Z')])).toEqual([]);
  });

  it('regression: a manipulated plan cannot earn the bonus without the real completions', () => {
    // A crafted or directly saved plan whose rows claim completion but have no matching activity that day.
    expect(bonus([session('t1', ['notes'])], [])).toEqual([]);
    // Activity for a different topic, or done before the session was created, does not satisfy it.
    expect(bonus([session('t1', ['notes'])], [notes('n1', 't7')])).toEqual([]);
    expect(bonus([session('t1', ['notes'])], [notes('n1', 't1', '2026-12-01T07:00:00Z')])).toEqual([]);
    // A quiz on a topic the planned session does not cover does not count.
    expect(bonus([session('t1', ['quiz'])], [event('q1', 'Quiz', '2026-12-01T11:00:00Z')])).toEqual([]);
    // An unfinished flashcard session does not count.
    expect(bonus([session('t1', ['flashcards'])], [event('f1', 'Flashcards', '2026-12-01T10:00:00Z', { completed: false })])).toEqual([]);
    // Skipping the rest of the day's plan forfeits the bonus instead of shrinking the plan to what was done.
    expect(bonus([session('t1', ['notes']), session('t2', ['quiz'], 'skipped')], [notes('n1', 't1')])).toEqual([]);
  });

  it('reports a new bonus only for the completion that finished the plan', () => {
    const events = [notes('n1', 't1')];
    const before = summarise([], [session('t1', ['notes'], 'in_progress')], 'UTC', '2026-12-01');
    const after = summarise(events, [session('t1', ['notes'])], 'UTC', '2026-12-01');
    expect(rewardFor(before, after, 'n1')).toMatchObject({ xp: 10, plan: 20, achievements: ['First steps', 'Plan complete'] });
    expect(after.xp).toBe(30);
    const later = summarise([...events, event('q1', 'Quiz', '2026-12-01T12:00:00Z')], [session('t1', ['notes'])], 'UTC', '2026-12-01');
    expect(rewardFor(after, later, 'q1')).toMatchObject({ xp: 20, plan: 0, achievements: ['Put to the test'] });
  });
});

describe('achievements', () => {
  it('unlock once from existing evidence, with the date first earned', () => {
    const events = [
      event('n1', 'Notes', '2026-12-01T09:00:00Z'), event('f1', 'Flashcards', '2026-12-02T09:00:00Z', { completed: true }),
      event('q1', 'Quiz', '2026-12-03T09:00:00Z'), event('n2', 'Notes', '2026-12-03T10:00:00Z', { subjectId: 's2', topicId: 't9' }),
      event('q2', 'Quiz', '2026-12-03T11:00:00Z'), // a repeat does not unlock anything twice
    ];
    const unlocked = Object.fromEntries(summarise(events, [], 'UTC', '2026-12-03').achievements.map(item => [item.id, item.unlockedOn]));
    expect(unlocked).toEqual({
      'first-activity': '2026-12-01', 'first-flashcards': '2026-12-02', 'first-quiz': '2026-12-03', 'first-diagnostic': null,
      'first-plan': null, 'steady-streak': '2026-12-03', 'two-subjects': '2026-12-03',
    });
  });
});

describe('server reads', () => {
  it('scopes every read to the signed-in owner and never writes XP', async () => {
    const { client, filters, rpc } = gamificationFixture();
    const { completionReward } = await import('../src/lib/gamification/server');
    const reward = await completionReward(client, 'owner-a', 'n1');
    expect(reward).toMatchObject({ xp: 10 });
    expect(filters.length).toBeGreaterThan(0);
    expect(filters.every(item => item.owner === 'owner-a')).toBe(true);
    // The only RPC is the existing evidence-based plan sync; there is no XP write.
    expect(rpc).toEqual(['sync_study_plan']);
  });
});

describe('demo and personal presentation', () => {
  it('builds the demo from labelled sample values with the same shape and rules', () => {
    const demo = demoGamification(initial);
    expect(demo.sample).toBe(true);
    expect(demo.xp).toBeGreaterThanOrEqual(profileSample.xp);
    expect(demo.level).toEqual(levelFor(demo.xp));
    expect(demo.achievements.map(item => item.id)).toEqual(summarise([], [], 'UTC', '2026-12-10').achievements.map(item => item.id));
  });
});

// The personal and demo Profiles render this same component.
describe('Study progress presentation', () => {
  it('renders a zero streak cleanly, with value, label and longest streak as separate lines', async () => {
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { createElement } = await import('react');
    const { ProgressSummary } = await import('../src/components/progress-summary');
    const html = renderToStaticMarkup(createElement(ProgressSummary, { stats: summarise([], [], 'UTC', '2026-12-10') }));
    expect(html).toContain('<strong>0 days</strong><small class="quiet">Current streak</small><small class="quiet">Longest · 0 days</small>');
    expect(html).not.toMatch(/Current streak0/);
    expect(html).toContain('Level 1');
  });
});
