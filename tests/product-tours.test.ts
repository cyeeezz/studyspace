import { describe, expect, it } from 'vitest';
import { featureTours, readTourPreferences, tourKey } from '../src/lib/product-tours';

describe('contextual tutorial preference boundaries', () => {
  it('isolates accounts and demo from the previous version', () => {
    expect(new Set([tourKey('demo'), tourKey('account:a'), tourKey('account:b'), 'studyspace:tour:v1:demo']).size).toBe(4);
  });
  it('recovers from blocked, malformed and unrelated stored data', () => {
    for (const raw of [null, 'unavailable', '{broken', 'null', '[]']) expect(readTourPreferences(raw)).toMatchObject({ tours: {} });
    expect(readTourPreferences('{"all":"true","tours":{"home":{"status":"delete","step":3},"unknown":{"status":"complete","step":"x"}}}')).toEqual({ all: false, tours: {} });
  });
  it('keeps an unfinished step and separately completed or skipped contexts', () => {
    const value = { all: true, tours: { home: { status: 'active', step: 'reason' }, materials: { status: 'skipped', step: 'browse' }, profile: { status: 'complete', step: 'routine' } } };
    expect(readTourPreferences(JSON.stringify(value))).toEqual(value);
  });
  it('covers the seven feature families with short local tours and unique steps', () => {
    expect(new Set(featureTours.map(tour => tour.family)).size).toBe(7);
    expect(new Set(featureTours.map(tour => tour.id)).size).toBe(featureTours.length);
    for (const tour of featureTours) {
      expect(tour.steps.length).toBeLessThanOrEqual(7);
      expect(new Set(tour.steps.map(step => step.id)).size).toBe(tour.steps.length);
    }
  });
});
