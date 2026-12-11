import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { analysisParts, documentOutline, sectionStatus } from '../src/lib/analysis/outline';
import { chunkSources } from '../src/lib/materials/processing';
import { caseChunks, evaluateDraft, mathsCase, scienceCase } from './fixtures/analysis-evaluation';
import type { GeneratedAnalysis } from '../src/lib/analysis/model';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/materials/data', async () => {
  const fixtures = await import('./fixtures/analysis-evaluation');
  return {
    MaterialsError: class extends Error { constructor(readonly status: number, message: string) { super(message); } },
    requireMaterialSubject: async () => {},
    readReadyMaterialChunks: async () => [{ document: { id: 'doc' }, chunks: fixtures.caseChunks(fixtures.scienceCase) }],
  };
});

const spans = (sections: ReturnType<typeof documentOutline>['sections']) => sections.map(section => [section.title, section.startPage, section.endPage]);

describe('document outline', () => {
  it('finds section headings and their page spans in science notes, ignoring structural labels', () => {
    const outline = documentOutline(caseChunks(scienceCase));
    expect(spans(outline.sections)).toEqual([
      ['Enzyme Structure', 1, 2], ['Factors Affecting Enzyme Activity', 2, 2], ['Enzyme Inhibition', 3, 3], ['Industrial Uses of Enzymes', 4, 4],
    ]);
  });

  it('handles numbered maths headings, formulas, repeated footers and page numbers', () => {
    const outline = documentOutline(caseChunks(mathsCase));
    expect(spans(outline.sections)).toEqual([
      ['1. Gradients and the Derivative', 1, 1], ['2. The Power Rule', 2, 2], ['3. The Chain Rule', 2, 3], ['4. Stationary Points', 3, 3],
    ]);
    expect(outline.furniture).toEqual(['calculus notes']);
  });

  it('splits long documents at section boundaries and never starts a part mid-section', () => {
    const filler = (n: number) => Array.from({ length: n }, (_, i) => `Sentence ${i} explains the process in more detail for revision.`).join(' ');
    const pages = [
      `Alpha Topic\n${filler(55)}`, `${filler(20)}.\nBeta Topic\n${filler(40)}`, `${filler(55)}`,
      `${filler(10)}.\nGamma Topic\n${filler(45)}`, `${filler(55)}`, `Delta Topic\n${filler(50)}`,
    ];
    const chunks = chunkSources(pages, true);
    const parts = analysisParts(chunks);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every(part => part.fits)).toBe(true);
    expect(parts.flatMap(part => part.sections)).toEqual(['Alpha Topic', 'Beta Topic', 'Gamma Topic', 'Delta Topic']);
    const outline = documentOutline(chunks);
    for (const part of parts.slice(1)) {
      // A part begins on the page where its first section starts; any earlier text on that page is a continuation.
      const first = outline.sections.find(section => section.title === part.sections[0])!;
      expect(part.from).toBe(first.startPage);
      expect(sectionStatus(first, part)).toBe('included');
    }
    expect(parts.at(-1)!.to).toBe(6);
  });

  it('labels sections outside, continuing into, or wholly inside a page range', () => {
    const section = { title: 'S', start: 0, end: 1 };
    expect(sectionStatus({ ...section, startPage: 4, endPage: 6 }, { from: 6, to: 10 })).toBe('continues');
    expect(sectionStatus({ ...section, startPage: 6, endPage: 7 }, { from: 6, to: 10 })).toBe('included');
    expect(sectionStatus({ ...section, startPage: 9, endPage: 11 }, { from: 6, to: 10 })).toBe('partial');
    expect(sectionStatus({ ...section, startPage: 10, endPage: 11 }, { from: 6, to: 10 })).toBe('later');
    expect(sectionStatus({ ...section, startPage: 1, endPage: 2 }, { from: 6, to: 10 })).toBe('not_selected');
  });
});

describe('deterministic analysis evaluation', () => {
  const chunks = caseChunks(scienceCase);
  const outline = documentOutline(chunks);
  const sectionChunk = (title: string) => chunks.find(chunk => outline.sections.find(section => section.title === title)!.startPage === chunk.page_number)!.id;
  const topic = (key: string, title: string, section: string) => ({ key, title, summary: 'Grounded summary.', objectives: [], concepts: [], difficulty: null, sources: [sectionChunk(section)], existing: null });

  it('accepts a structure that follows the material', () => {
    const draft: GeneratedAnalysis = {
      topics: [topic('structure', 'Enzyme Structure', 'Enzyme Structure'), topic('factors', 'Factors Affecting Enzyme Activity', 'Factors Affecting Enzyme Activity'),
        topic('inhibition', 'Enzyme Inhibition', 'Enzyme Inhibition'), topic('industry', 'Industrial Uses of Enzymes', 'Industrial Uses of Enzymes')],
      edges: [
        { source: 'structure', target: 'factors', kind: 'prerequisite', reason: 'Building on enzyme structure.' },
        { source: 'structure', target: 'inhibition', kind: 'prerequisite', reason: 'Requires the active site.' },
        { source: 'industry', target: 'factors', kind: 'related', reason: 'Useful context only.' },
      ],
    };
    expect(evaluateDraft(scienceCase, draft, chunks)).toEqual({ coverage: 1, prerequisiteRecall: 1, issues: [] });
  });

  it('flags the failure patterns seen in the Biology analysis', () => {
    const draft: GeneratedAnalysis = {
      topics: [topic('structure', 'Enzyme Structure', 'Enzyme Structure'), topic('denature', 'Denaturation at High Temperatures', 'Factors Affecting Enzyme Activity'),
        topic('points', 'Key points', 'Enzyme Inhibition'), topic('industry', 'Industrial Uses of Enzymes', 'Enzyme Inhibition'),
        topic('inhibition', 'Enzyme Inhibition', 'Enzyme Inhibition')],
      edges: [{ source: 'industry', target: 'inhibition', kind: 'prerequisite', reason: 'Comes first in the document.' }],
    };
    const result = evaluateDraft(scienceCase, draft, chunks);
    expect(result.coverage).toBe(0.75);
    expect(result.issues).toEqual([
      'Topic does not match a learning unit in the material: Denaturation at High Temperatures',
      'Structural label became a topic: Key points',
      'Industrial Uses of Enzymes cites no passage from its own section',
      'Prerequisite contradicts the material: industry → inhibition',
    ]);
  });

  it('evaluates maths materials with the same checks', () => {
    const maths = caseChunks(mathsCase);
    const mathsOutline = documentOutline(maths);
    const cite = (title: string) => [maths.find(chunk => chunk.page_number === mathsOutline.sections.find(section => section.title === title)!.startPage)!.id];
    const unit = (key: string, title: string) => ({ key, title, summary: 'x', objectives: [], concepts: [], difficulty: null, sources: cite(title), existing: null });
    const draft: GeneratedAnalysis = {
      topics: [unit('derivative', '1. Gradients and the Derivative'), unit('power', '2. The Power Rule'), unit('chain', '3. The Chain Rule'), unit('stationary', '4. Stationary Points')],
      edges: [{ source: 'chain', target: 'stationary', kind: 'prerequisite', reason: 'Order.' }, { source: 'derivative', target: 'power', kind: 'prerequisite', reason: 'Using the derivative.' }],
    };
    const result = evaluateDraft(mathsCase, draft, maths);
    expect(result.coverage).toBe(1);
    expect(result.issues).toEqual(['Prerequisite contradicts the material: chain → stationary']);
  });
});

describe('analysis request with mocked inference', () => {
  const fetchMock = vi.fn<typeof fetch>();
  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(console, 'info').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubEnv('FIREWORKS_API_KEY', 'fixture-key');
    vi.stubEnv('FIREWORKS_MODEL', 'accounts/fixture/models/mock');
    vi.stubEnv('STUDYSPACE_TOPIC_ANALYSIS_ENABLED', '1');
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); fetchMock.mockReset(); });

  it('sends the outline, section labels and existing structure, and maps an existing-topic hint back', async () => {
    const existingTopics = [
      { id: 'aaaaaaaa-0000-4000-8000-000000000001', title: 'Enzyme Structure', summary: 'Active sites and specificity.', parent_id: null },
      { id: 'aaaaaaaa-0000-4000-8000-000000000002', title: 'Biological Catalysts', summary: '', parent_id: null },
    ];
    const finishes: Record<string, unknown>[] = [];
    const tables: Record<string, unknown[]> = {
      topics: existingTopics,
      topic_edges: [{ source_id: existingTopics[1].id, target_id: existingTopics[0].id, kind: 'related' }],
    };
    const client = {
      from: (table: string) => {
        const query: Record<string, unknown> = {};
        for (const name of ['select', 'eq', 'order']) query[name] = () => query;
        query.limit = () => Object.assign(Promise.resolve({ data: tables[table], error: null }), { returns: async () => ({ data: tables[table], error: null }) });
        return query;
      },
      rpc: async (name: string, args: Record<string, unknown>) => name === 'reserve_topic_analysis'
        ? { data: { state: 'reserved', id: 'bbbbbbbb-run', reservation: 'token' }, error: null }
        : (finishes.push(args), { data: true, error: null }),
    };
    fetchMock.mockImplementationOnce(async (_url, init) => {
      const envelope = JSON.parse(JSON.parse(String(init?.body)).messages[1].content);
      const inhibition = envelope.sources.find((source: { sections: string[] }) => source.sections.includes('Enzyme Inhibition')).id;
      return Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({
        topics: [{ key: 'inhibition', title: 'Enzyme Inhibition', summary: 'Competitive and non-competitive inhibition.', objectives: [], concepts: [], difficulty: null, sources: [inhibition], existing: null },
          { key: 'structure', title: 'Active sites', summary: 'More on active sites.', objectives: [], concepts: [], difficulty: null, sources: [envelope.sources[0].id], existing: 'e1' }],
        edges: [{ source: 'structure', target: 'inhibition', kind: 'prerequisite', reason: 'Requires the active site.' }],
      }) } }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } });
    });
    const { analyseMaterials } = await import('../src/lib/analysis/server');
    // @ts-expect-error minimal fake Supabase client
    await analyseMaterials({ client, owner: 'owner', subject: 'subject' }, ['doc'], true, { from: 2, to: 4 });

    const envelope = JSON.parse(JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).messages[1].content);
    expect(envelope.document_outline).toEqual([
      { source: 1, title: 'Enzyme Structure', status: 'continues', pages: '1-2' },
      { source: 1, title: 'Factors Affecting Enzyme Activity', status: 'included', pages: '2' },
      { source: 1, title: 'Enzyme Inhibition', status: 'included', pages: '3' },
      { source: 1, title: 'Industrial Uses of Enzymes', status: 'included', pages: '4' },
    ]);
    expect(envelope.sources[0]).toMatchObject({ id: 's1', page: 2, sections: ['Enzyme Structure', 'Factors Affecting Enzyme Activity'] });
    expect(envelope.existing_topics).toEqual([
      { id: 'e1', title: 'Enzyme Structure', parent: null, summary: 'Active sites and specificity.' },
      { id: 'e2', title: 'Biological Catalysts', parent: null },
    ]);
    expect(envelope.existing_relationships).toEqual([{ source: 'e2', target: 'e1', kind: 'related' }]);
    expect(JSON.stringify(envelope)).not.toContain(existingTopics[0].id);
    const draft = finishes[0].p_draft as GeneratedAnalysis;
    expect(draft.topics.find(item => item.key === 'structure')?.existing).toBe(existingTopics[0].id);
  });
});
