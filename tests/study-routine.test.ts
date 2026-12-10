import { describe, expect, it } from 'vitest';
import { durationLabel, newRoutine, routineSummary, selectedSetupStage, setupStage } from '../src/lib/study-routine';

describe('personal setup compatibility', () => {
  it('resumes old checkpoints and only allows returning to unlocked stages', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8].map(setupStage)).toEqual([1, 2, 2, 3, 3, 3, 4, 4]);
    expect(selectedSetupStage(3, '1')).toBe(1);
    expect(selectedSetupStage(2, '4')).toBe(2);
    expect(selectedSetupStage(8, 'nope')).toBe(4);
  });

  it('calculates capacity from both individual days and the separate cap', () => {
    expect(routineSummary(newRoutine.weekday_minutes)).toEqual({ total: 300, active: 5, effective: 300 });
    expect(routineSummary([0, 40, 15, 0, 30, 0, 0], 80)).toEqual({ total: 85, active: 3, effective: 80 });
    expect(routineSummary([0, 0, 0, 0, 0, 0, 0], 300)).toEqual({ total: 0, active: 0, effective: 0 });
    expect(routineSummary([60], 0).effective).toBe(0);
    expect(durationLabel(90)).toBe('1 hour 30 minutes');
  });
});

it('preserves distinct weekly caps and formats exact custom routines', async () => {
  const { independentWeeklyLimit, routineDescription } = await import('../src/lib/study-routine');
  const custom = { weekday_minutes: [43, 30, 0, 0, 0, 0, 0], weekly_limit: 50, session_minutes: 27 };
  expect(independentWeeklyLimit(custom)).toBe(50);
  expect(independentWeeklyLimit({ ...custom, weekly_limit: 73 })).toBeUndefined();
  expect(routineDescription(custom)).toBe('Custom routine · 2 study days · 50 min/week · 27 min sessions');
});
