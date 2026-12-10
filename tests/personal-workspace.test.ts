import { describe, expect, it } from 'vitest';
import { availabilityInput, durationInput, edgeInput, examInput, profileInput, subjectInput, topicInput, workspaceDate } from '../src/lib/personal-workspace';

describe('personal workspace inputs', () => {
  it('accepts a named profile and a time zone and rejects invalid zones', () => {
    const input = { display_name: ' Alex ', timezone: 'Asia/Kuala_Lumpur', appearance: 'dark' };
    expect(profileInput.parse(input).display_name).toBe('Alex');
    expect(profileInput.safeParse({ ...input, timezone: 'GMT+99' }).success).toBe(false);
    expect(profileInput.safeParse({ ...input, display_name: ' ' }).success).toBe(false);
    expect(workspaceDate(input.timezone, new Date('2026-12-10T17:00:00Z'))).toBe('2026-12-11');
  });

  it('allows zero-minute days and rejects missing, fractional or out-of-bounds preferences', () => {
    const input = { weekday_minutes: ['0', '60', '0', '60', '0', '0', '0'], weekly_limit: '120' };
    expect(availabilityInput.parse(input).weekday_minutes).toEqual([0, 60, 0, 60, 0, 0, 0]);
    expect(availabilityInput.safeParse({ ...input, weekday_minutes: ['0'] }).success).toBe(false);
    expect(availabilityInput.safeParse({ ...input, weekly_limit: '10081' }).success).toBe(false);
    expect(durationInput.safeParse({ session_minutes: '5.5' }).success).toBe(false);
  });

  it('validates subject colours, exam dates, manual topics and edge endpoints', () => {
    expect(subjectInput.safeParse({ name: 'Biology', colour: 'green' }).success).toBe(false);
    expect(examInput.safeParse({ title: 'Paper 1', exam_date: '2027-02-29', reminder_date: '' }).success).toBe(false);
    expect(examInput.safeParse({ title: 'Paper 1', exam_date: '2027-02-21', reminder_date: '2027-02-22' }).success).toBe(false);
    expect(topicInput.parse({ title: 'X', summary: '', objectives: '', difficulty: '', parent_id: '' }).parent_id).toBeNull();
    const id = 'a1000000-0000-4000-8000-000000000001';
    expect(edgeInput.safeParse({ source_id: id, target_id: id, kind: 'related' }).success).toBe(false);
  });
});
