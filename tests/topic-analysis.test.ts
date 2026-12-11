import { describe, expect, it } from 'vitest';
import { analysisLimits, analysisRequestSchema, generatedSchema, modelSchema, pageParts, resolveSourceLabels, validateGrounding } from '../src/lib/analysis/model';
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

describe('page parts for long PDFs', () => {
  const page = (number: number, characters: number, chunks = 1) =>
    Array.from({ length: chunks }, () => ({ page_number: number, content: 'x'.repeat(Math.round(characters / chunks)) }));

  it('splits a long document into consecutive page ranges that each fit, without dropping pages', () => {
    const chunks = Array.from({ length: 10 }, (_, index) => page(index + 1, 1978, index < 8 ? 2 : 1)).flat();
    const parts = pageParts(chunks);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every(part => part.fits && part.characters <= analysisLimits.sourceCharacters)).toBe(true);
    expect(parts[0].from).toBe(1);
    expect(parts.at(-1)?.to).toBe(10);
    parts.slice(1).forEach((part, index) => expect(part.from).toBe(parts[index].to + 1));
    expect(parts.reduce((total, part) => total + part.characters, 0)).toBe(chunks.reduce((total, chunk) => total + chunk.content.length, 0));
  });

  it('flags a single page that is too long on its own and offers nothing for unpaged text', () => {
    expect(pageParts([...page(1, 3000), ...page(2, 15000), ...page(3, 3000)])).toEqual([
      { from: 1, to: 1, characters: 3000, fits: true },
      { from: 2, to: 2, characters: 15000, fits: false },
      { from: 3, to: 3, characters: 3000, fits: true },
    ]);
    expect(pageParts([{ page_number: null, content: 'pasted text' }])).toEqual([]);
  });

  it('accepts a page range only for one document', () => {
    const id = '00000000-0000-4000-8000-000000000001';
    const other = '00000000-0000-4000-8000-000000000002';
    expect(analysisRequestSchema.safeParse({ documents: [id], pages: { from: 1, to: 6 } }).success).toBe(true);
    expect(analysisRequestSchema.safeParse({ documents: [id, other], pages: { from: 1, to: 6 } }).success).toBe(false);
    expect(analysisRequestSchema.safeParse({ documents: [id], pages: { from: 7, to: 6 } }).success).toBe(false);
    expect(analysisRequestSchema.safeParse({ documents: [id], pages: { from: 1, to: 6, extra: true } }).success).toBe(false);
  });
});

describe('short source labels', () => {
  const ids = ['bb21de6a-da6c-4e20-9ca9-e712e3fb385e', 'cc21de6a-da6c-4e20-9ca9-e712e3fb385e'];
  const existingTopic = { id: 'dd21de6a-da6c-4e20-9ca9-e712e3fb385e', title: 'Cells' };
  const suggestion = (sources: string[], existing: string | null = null) => modelSchema.parse({ topics: [{ key: 'cells', title: 'Cell structure', summary: 'Organelles and their roles.', concepts: [], objectives: [], difficulty: null, sources, existing }], edges: [] });

  it('maps labels back to the exact chunk IDs and keeps only a real existing topic', () => {
    const resolved = resolveSourceLabels(suggestion(['s2', 's1'], existingTopic.id), ids, [existingTopic]);
    expect(resolved.topics[0].sources).toEqual([ids[1], ids[0]]);
    expect(resolved.topics[0].existing).toBe(existingTopic.id);
    expect(resolveSourceLabels(suggestion(['s1'], 'not-a-topic'), ids, [existingTopic]).topics[0].existing).toBeNull();
  });

  it('rejects unknown or malformed labels instead of guessing', () => {
    expect(() => resolveSourceLabels(suggestion(['s3']), ids, [])).toThrow('Unknown source reference.');
    expect(modelSchema.safeParse({ topics: [{ key: 'cells', title: 'Cells', summary: 'x', concepts: [], objectives: [], difficulty: null, sources: [ids[0]], existing: null }], edges: [] }).success).toBe(false);
  });
});
