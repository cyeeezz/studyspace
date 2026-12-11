import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const owner = 'owner-a';
const subject = '99999999-9999-4999-8999-999999999999';
const topicId = 'aaaaaaaa-0000-4000-8000-000000000001';
const chunkIds = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'];
type Row = Record<string, unknown>;

// Records every filter so tests can check that each query is scoped to the owner and subject.
function fakeClient(tables: Record<string, Row[]>, rpc: (name: string, args: Row) => { data: unknown; error: unknown }) {
  const queries: { table: string; filters: [string, string, unknown][] }[] = [];
  const calls: { name: string; args: Row }[] = [];
  const client = {
    from(table: string) {
      const entry = { table, filters: [] as [string, string, unknown][] };
      queries.push(entry);
      const rows = () => (tables[table] ?? []).filter(row => entry.filters.every(([op, column, value]) => {
        if (!(column in row)) return true;
        if (op === 'eq') return row[column] === value;
        if (op === 'in') return (value as unknown[]).includes(row[column]);
        if (op === 'is') return row[column] === value;
        return true;
      }));
      const builder: Record<string, unknown> = {};
      for (const name of ['select', 'order', 'limit', 'not']) builder[name] = () => builder;
      for (const op of ['eq', 'in', 'is']) builder[op] = (column: string, value: unknown) => { entry.filters.push([op, column, value]); return builder; };
      builder.returns = async () => ({ data: rows(), error: null });
      builder.maybeSingle = async () => ({ data: rows()[0] ?? null, error: null });
      builder.then = (resolve: (value: unknown) => void) => resolve({ data: rows(), count: rows().length, error: null });
      return builder;
    },
    rpc: async (name: string, args: Row) => { calls.push({ name, args }); return rpc(name, args); },
  };
  return { client, queries, calls };
}

const baseTables = () => ({
  topics: [{ id: topicId, owner_id: owner, subject_id: subject, title: 'Enzyme structure', summary: 'Active sites.', objectives: 'Describe the active site\nExplain specificity', parent_id: null }],
  topic_material_sources: chunkIds.map(chunk_id => ({ owner_id: owner, subject_id: subject, topic_id: topicId, chunk_id })),
  document_chunks: chunkIds.map((id, ordinal) => ({ id, owner_id: owner, subject_id: subject, document_id: 'doc', page_number: ordinal + 1, ordinal, content: `PASSAGE-${ordinal}`, documents: { title: 'Synthetic', status: 'ready' } })),
  resources: [] as Row[],
});
const reply = (content: string, finish = 'stop') => Response.json({ choices: [{ finish_reason: finish, message: { content } }], usage: { prompt_tokens: 10, completion_tokens: 20, total_tokens: 30, completion_tokens_details: { reasoning_tokens: 0 } } });
const notes = (sources = ['s1']) => JSON.stringify({ overview: 'Overview.', sections: [{ heading: 'Key concepts', sources, explanation: ['Enzymes are catalysts.'], key_points: [], definitions: [], steps: [], formulas: [], examples: [], code: [], comparison: [] }], takeaways: ['Active sites matter.'] });
const reserved = { data: { state: 'reserved', id: 'cccccccc-run', reservation: 'token' }, error: null };

describe('learning resource generation with mocked inference', () => {
  const fetchMock = vi.fn<typeof fetch>();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(console, 'info').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubEnv('FIREWORKS_API_KEY', 'fixture-key');
    vi.stubEnv('FIREWORKS_MODEL', 'accounts/fixture/models/mock');
    vi.stubEnv('STUDYSPACE_TOPIC_ANALYSIS_ENABLED', '1');
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });
  const server = () => import('../src/lib/learning-resources/server');
  const finished = (status = 'applied') => (name: string) => name === 'reserve_resource_generation' ? reserved
    : name === 'finish_resource_generation' ? { data: { status, resource: 'resource-id' }, error: null } : { data: null, error: null };

  it('sends only the topic’s linked passages with bounded notes settings and saves numbered citations', async () => {
    fetchMock.mockResolvedValueOnce(reply(notes(['s2', 's1'])));
    const fake = fakeClient(baseTables(), finished());
    const { generateResource } = await server();
    await expect(generateResource({ client: fake.client as never, owner, subject }, topicId, 'notes', false)).resolves.toMatchObject({ status: 'applied' });
    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(body).toMatchObject({ max_tokens: 3600, reasoning_effort: 'low' });
    const envelope = JSON.parse(body.messages[1].content);
    expect(envelope.sources.map((source: { id: string; text: string }) => [source.id, source.text])).toEqual([['s1', 'PASSAGE-0'], ['s2', 'PASSAGE-1']]);
    expect(envelope.topic.objectives).toEqual(['Describe the active site', 'Explain specificity']);
    const finish = fake.calls.find(call => call.name === 'finish_resource_generation')!.args;
    expect(finish.p_failure).toBeNull();
    expect(finish.p_draft).toMatchObject({ title: 'Enzyme structure', citations: [{ ordinal: 1, chunk_id: chunkIds[1] }, { ordinal: 2, chunk_id: chunkIds[0] }] });
    expect(String((finish.p_draft as Row).body)).toContain('Sources: [1] [2]');
    // Every read is scoped to the signed-in owner and the subject.
    for (const query of fake.queries) {
      expect(query.filters).toContainEqual(['eq', 'owner_id', owner]);
      expect(query.filters).toContainEqual(['eq', 'subject_id', subject]);
    }
  });

  it('reuses a saved resource and never calls the provider for it', async () => {
    const tables = baseTables();
    tables.resources = [{ id: 'saved', owner_id: owner, topic_id: topicId, kind: 'notes' }];
    const fake = fakeClient(tables, finished());
    const { generateResource } = await server();
    await expect(generateResource({ client: fake.client as never, owner, subject }, topicId, 'notes', false)).resolves.toEqual({ status: 'existing', resource: 'saved' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(fake.calls).toHaveLength(0);
  });

  it('reports an honest unavailable state for topics without linked material, too much material, or disabled generation', async () => {
    const { generateResource } = await server();
    const empty = baseTables(); empty.topic_material_sources = [];
    await expect(generateResource({ client: fakeClient(empty, finished()).client as never, owner, subject }, topicId, 'notes', false)).rejects.toMatchObject({ status: 422 });
    const large = baseTables(); large.document_chunks = large.document_chunks.map(chunk => ({ ...chunk, content: 'x'.repeat(8000) }));
    await expect(generateResource({ client: fakeClient(large, finished()).client as never, owner, subject }, topicId, 'flashcards', false)).rejects.toMatchObject({ status: 413 });
    vi.stubEnv('STUDYSPACE_TOPIC_ANALYSIS_ENABLED', '0');
    await expect(generateResource({ client: fakeClient(baseTables(), finished()).client as never, owner, subject }, topicId, 'notes', false)).rejects.toMatchObject({ status: 503 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ['an unknown source label', () => reply(notes(['s7'])), 'sources'],
    ['truncated output', () => reply('{"overview":"Over', 'length'), 'truncated'],
    ['malformed JSON', () => reply('{not json'), 'invalid_json'],
    ['a schema violation', () => reply(JSON.stringify({ overview: 'x', sections: [], takeaways: [] })), 'schema'],
  ])('saves nothing for %s and records the precise failure', async (_label, response, failure) => {
    fetchMock.mockResolvedValueOnce(response());
    const fake = fakeClient(baseTables(), (name) => name === 'reserve_resource_generation' ? reserved : { data: { status: 'failed' }, error: null });
    const { generateResource } = await server();
    await expect(generateResource({ client: fake.client as never, owner, subject }, topicId, 'notes', false)).rejects.toMatchObject({ status: 502 });
    expect(fake.calls.find(call => call.name === 'finish_resource_generation')!.args).toMatchObject({ p_draft: null, p_failure: failure });
  });

  it('validates flashcards with their own budget and rejects duplicate questions', async () => {
    const card = (front: string) => ({ kind: 'concept', front, back: 'An answer.', sources: ['s1'] });
    fetchMock.mockResolvedValueOnce(reply(JSON.stringify({ cards: [card('What is A?'), card('What is B?'), card('What is C?'), card('What is a?')] })));
    const fake = fakeClient(baseTables(), (name) => name === 'reserve_resource_generation' ? reserved : { data: { status: 'failed' }, error: null });
    const { generateResource } = await server();
    await expect(generateResource({ client: fake.client as never, owner, subject }, topicId, 'flashcards', true)).rejects.toMatchObject({ status: 502 });
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toMatchObject({ max_tokens: 2400 });
    expect(fake.calls.find(call => call.name === 'finish_resource_generation')!.args).toMatchObject({ p_failure: 'schema' });
    expect(fake.calls.find(call => call.name === 'reserve_resource_generation')!.args).toMatchObject({ p_repeat: true, p_sources: chunkIds });
  });

  it('reuses an identical earlier run and reports limits without calling the provider', async () => {
    const { generateResource } = await server();
    const reuse = fakeClient(baseTables(), () => ({ data: { state: 'existing', id: 'earlier' }, error: null }));
    await expect(generateResource({ client: reuse.client as never, owner, subject }, topicId, 'notes', true)).resolves.toEqual({ status: 'existing', run: 'earlier' });
    const limited = fakeClient(baseTables(), () => ({ data: { state: 'limit', reason: 'daily', available_at: '2026-12-12T02:00:00+00:00' }, error: null }));
    await expect(generateResource({ client: limited.client as never, owner, subject }, topicId, 'notes', true))
      .rejects.toMatchObject({ status: 429, details: { limit: 'daily', availableAt: '2026-12-12T02:00:00+00:00' } });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('shows deleted sources as removed rather than as live links', async () => {
    const tables = {
      ...baseTables(),
      resources: [{ id: 'notes-1', owner_id: owner, subject_id: subject, topic_id: topicId, kind: 'notes', title: 'Enzyme structure', current_version: 2, updated_at: '2026-12-11T00:00:00Z' }],
      resource_versions: [{ id: 'v2', owner_id: owner, resource_id: 'notes-1', version: 2, origin: 'edited', body: 'Text [1] [2]', created_at: '2026-12-11T00:00:00Z' }],
      resource_citations: [
        { owner_id: owner, version_id: 'v2', ordinal: 1, card_id: null, chunk_id: chunkIds[0], document_title: 'Synthetic', page_number: 1, document_chunks: { document_id: 'doc' } },
        { owner_id: owner, version_id: 'v2', ordinal: 2, card_id: null, chunk_id: null, document_title: 'Removed file', page_number: 3, document_chunks: null },
      ],
      resource_generation_runs: [], resource_sessions: [],
    };
    const fake = fakeClient(tables, (name) => name === 'resource_generation_allowance' ? { data: { limit: 20, used: 3, available_at: null }, error: null } : { data: null, error: null });
    const { readTopicResources } = await server();
    const view = await readTopicResources({ client: fake.client as never, owner, subject }, topicId);
    expect(view.sourceCount).toBe(2);
    expect(view.allowance).toEqual({ limit: 20, used: 3, availableAt: null });
    expect(view.notes).toMatchObject({ version: 2, origin: 'edited', body: 'Text [1] [2]' });
    expect(view.notes!.sources).toEqual([
      { ordinal: 1, title: 'Synthetic', location: 'Page 1', removed: false, href: `/account/subjects?subject=${subject}&material=doc#materials` },
      { ordinal: 2, title: 'Removed file', location: 'Page 3', removed: true, href: undefined },
    ]);
  });
});

describe('learning resources route', () => {
  afterEach(() => { vi.doUnmock('@/lib/supabase/server'); vi.resetModules(); });
  it('refuses signed-out requests before reading anything', async () => {
    vi.doMock('@/lib/supabase/server', () => ({ createServerSupabase: async () => ({ auth: { getUser: async () => ({ data: { user: null } }) } }) }));
    const { GET } = await import('../src/app/(personal)/account/study/resources/route');
    const response = await GET(new Request(`http://localhost:3000/account/study/resources?subject=${subject}&topic=${topicId}`));
    expect(response.status).toBe(401);
  });
  it('refuses cross-site writes', async () => {
    vi.doMock('@/lib/supabase/server', () => ({ createServerSupabase: async () => { throw new Error('should not be reached'); } }));
    const { POST } = await import('../src/app/(personal)/account/study/resources/route');
    const response = await POST(new Request(`http://localhost:3000/account/study/resources?subject=${subject}&action=generate`, {
      method: 'POST', headers: { origin: 'https://evil.example' }, body: JSON.stringify({ topic: topicId, kind: 'notes' }),
    }));
    expect(response.status).toBe(403);
  });
});
