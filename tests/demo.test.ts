import { describe, expect, it } from 'vitest';
import { calendarDays, dailySummary, dateKey, demoDay, fromKey, initial } from '../src/lib/demo';
describe('shared demo data', () => {
  it('uses the same tasks for daily counts and remaining time', () => {
    expect(dailySummary(initial.tasks, demoDay)).toMatchObject({ completed: 1, percent: 33, remaining: 40 });
    expect(dailySummary(initial.tasks, '2025-01-01')).toMatchObject({ completed: 0, percent: 0, remaining: 0 });
  });
  it('uses Monday-first weeks and includes all dates in a month', () => {
    expect(dateKey(calendarDays(fromKey(demoDay), false)[0])).toBe('2026-12-07');
    const dates = calendarDays(fromKey('2026-03-31'), true).map(dateKey);
    expect(dates).toHaveLength(42);
    expect(dates).toContain('2026-03-31');
  });
});
