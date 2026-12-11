import { dailySummary, demoDay, profileSample, type Demo } from '@/lib/demo';
import { demoActivityByDate } from '@/lib/activity-calendar';
import { achievementCatalogue, levelFor, xpRewards, type AchievementId, type Gamification } from './rules';

// Demo progress: the labelled sample totals plus activities completed in this browser on the fixed demo day, using
// the same reward values as the personal workspace. Nothing here is persisted beyond the demo's browser storage.
const sampleUnlocked: Partial<Record<AchievementId, string>> = {
  'first-activity': '2026-09-14', 'first-flashcards': '2026-09-15', 'first-quiz': '2026-09-21', 'steady-streak': '2026-10-02', 'two-subjects': '2026-10-05',
};

export function demoGamification(state: Pick<Demo, 'progress' | 'tasks'>): Gamification {
  const breakdown = demoActivityByDate(state).get(demoDay)?.breakdown ?? {};
  const activityXp = (breakdown.Notes ?? 0) * xpRewards.Notes + (breakdown.Flashcards ?? 0) * xpRewards.Flashcards + (breakdown.Quiz ?? 0) * xpRewards.Quiz;
  const { today, completed } = dailySummary(state.tasks, demoDay);
  const planDone = today.length > 0 && completed === today.length;
  const todayXp = activityXp + (planDone ? xpRewards.plan : 0);
  const xp = profileSample.xp + todayXp;
  const unlocked: Partial<Record<AchievementId, string>> = { ...sampleUnlocked, ...(planDone ? { 'first-plan': demoDay } : {}) };
  return {
    xp, todayXp, level: levelFor(xp), currentStreak: profileSample.currentStreak, longestStreak: profileSample.longestStreak, studiedToday: true,
    achievements: achievementCatalogue.map(item => ({ ...item, unlockedOn: unlocked[item.id] ?? null })), awards: [], planBonusToday: planDone, sample: true,
  };
}
