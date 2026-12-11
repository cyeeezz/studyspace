import { describe, expect, it } from 'vitest';
import { generatedSchema, validateGrounding } from '../src/lib/analysis/model';
const cite = 'bb21de6a-da6c-4e20-9ca9-e712e3fb385e';
const topic = { key: 'water', title: 'Water cycle', summary: 'Water moves through the environment.', concepts: ['Water'], objectives: ['Describe the cycle.'], difficulty: 2, existing: null, sources: [cite] };

describe('grounded topic analysis', () => {
  it('recognises a deterministic title match and deduplicates citations', () => {
    const draft = generatedSchema.parse({ topics: [{ ...topic, sources: [cite, cite] }], edges: [] });
    const result = validateGrounding(draft, new Set([cite]), [{ id: 'existing', title: 'water-cycle' }]);
    expect(result.topics[0]).toMatchObject({ existing: 'existing', sources: [cite] });
  });
  it('rejects out-of-scope citations and empty or invalid output', () => {
    const draft = generatedSchema.parse({ topics: [topic], edges: [] });
    expect(() => validateGrounding(draft, new Set(), [])).toThrow('Unknown source reference');
    expect(generatedSchema.safeParse({ topics: [], edges: [] }).success).toBe(false);
    expect(generatedSchema.safeParse({ topics: [{ ...topic, sources: ['invented'] }], edges: [] }).success).toBe(false);
  });
  it('rejects duplicate topics and missing relationship endpoints', () => {
    expect(() => validateGrounding(generatedSchema.parse({ topics: [topic, { ...topic, key: 'two' }], edges: [] }), new Set([cite]), [])).toThrow('Duplicate topic suggestions');
    expect(() => validateGrounding(generatedSchema.parse({
      topics: [topic], edges: [{ source: 'water', target: 'missing', kind: 'related', reason: 'Example' }],
    }), new Set([cite]), [])).toThrow('Invalid relationship endpoints');
  });
});
