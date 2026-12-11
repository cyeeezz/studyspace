import { describe, expect, it } from 'vitest';
import { safeReturnPath } from '../src/lib/account-auth';
import { demoMastery } from '../src/lib/demo-mastery';
import { initial } from '../src/lib/demo';
import { syncDemo, demoMasteryViews } from '../src/lib/demo-engine';

describe('post-sign-in return path', () => {
  it('keeps personal workspace paths, including their query', () => {
    expect(safeReturnPath('/account/profile')).toBe('/account/profile');
    expect(safeReturnPath('/account')).toBe('/account');
    expect(safeReturnPath('/account/study?mode=free&subject=s1')).toBe('/account/study?mode=free&subject=s1');
  });

  it('rejects external, protocol-relative, encoded and non-workspace destinations', () => {
    for (const value of ['https://evil.example/account', '//evil.example/account', '/\\evil.example', '/account\\..\\x', 'javascript:alert(1)',
      '/accounts', '/login', '/', '/profile', '/account/../welcome', '/%2F%2Fevil.example', 'account/profile', '/account\nSet-Cookie: x', '', null, 42, '/account/' + 'x'.repeat(600)]) {
      expect(safeReturnPath(value), String(value)).toBeNull();
    }
  });
});

describe('demo Estimated mastery sample', () => {
  it('uses labelled sample values and keeps unassessed subjects null, never 0', () => {
    const state = syncDemo(initial);
    const sample = demoMastery(state);
    expect(sample.caption).toMatch(/sample evidence/);
    const physics = sample.subjects.find(subject => subject.id === 'physics')!;
    expect(physics.summary).toMatchObject({ mastery: null, assessedTopics: 0 });
    expect(sample.rows.every(row => row.physics === null)).toBe(true);
    expect(sample.topics.filter(topic => topic.subjectId === 'physics').every(topic => topic.mastery === null && topic.state === 'Unassessed' && topic.confidence === null)).toBe(true);
    // Current values come from the mastery engine on the labelled sample evidence.
    expect(sample.topics.find(topic => topic.topicId === 'biology-1')!.mastery).toBe(demoMasteryViews(state)['biology-1'].mastery);
    expect(sample.rows.at(-1)!.biology).toBe(state.subjects.find(subject => subject.id === 'biology')!.mastery);
  });
});
