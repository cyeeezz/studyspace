import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const chunkIds = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', '33333333-3333-4333-8333-333333333333'];
const secretText = 'PRIVATE-NOTES';
vi.mock('@/lib/materials/data', () => ({
  MaterialsError: class extends Error { constructor(readonly status: number, message: string) { super(message); } },
  requireMaterialSubject: async () => {},
  readReadyMaterialChunks: async () => [{
    document: { id: 'doc' },
    chunks: chunkIds.map((id, index) => ({ id, ordinal: index, page_number: index + 1, content: `${secretText} page ${index + 1}` })),
  }],
}));

type Call = { name: string; args: Record<string, unknown> };
const topic = (key: string, sources: string[]) => ({ key, title: `Topic ${key}`, summary: 'Short summary.', concepts: [], objectives: [], difficulty: null, sources, existing: null });
const reply = (content: string, finishReason = 'stop', usage: object = { prompt_tokens: 900, completion_tokens: 400, total_tokens: 1300, completion_tokens_details: { reasoning_tokens: 0 } }) =>
  Response.json({ choices: [{ finish_reason: finishReason, message: { content } }], usage });

function fakeClient({ reserve = { state: 'reserved', id: 'aaaaaaaa-run', reservation: 'token' } as object, finishErrors = [] as object[] } = {}) {
  const calls: Call[] = [];
  const query: Record<string, unknown> = {};
  for (const name of ['select', 'eq', 'order', 'limit']) query[name] = () => query;
  query.returns = async () => ({ data: [], error: null });
  const client = {
    from: () => query,
    rpc: async (name: string, args: Record<string, unknown>) => {
      calls.push({ name, args });
      if (name === 'reserve_topic_analysis') return { data: reserve, error: null };
      const error = finishErrors.shift();
      return error ? { data: null, error } : { data: true, error: null };
    },
  };
  return { client, calls, finishes: () => calls.filter(call => call.name === 'finish_topic_analysis').map(call => call.args) };
}

describe('topic analysis flow with mocked inference', () => {
  const fetchMock = vi.fn<typeof fetch>();
  const logs: string[] = [];
  beforeEach(() => {
    fetchMock.mockReset();
    logs.length = 0;
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(console, 'warn').mockImplementation((...args) => { logs.push(args.join(' ')); });
    vi.spyOn(console, 'info').mockImplementation((...args) => { logs.push(args.join(' ')); });
    vi.stubEnv('FIREWORKS_API_KEY', 'fixture-key');
    vi.stubEnv('FIREWORKS_MODEL', 'accounts/fixture/models/mock');
    vi.stubEnv('STUDYSPACE_TOPIC_ANALYSIS_ENABLED', '1');
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

  async function run(client: object, pages?: { from: number; to: number }) {
    const { analyseMaterials } = await import('../src/lib/analysis/server');
    // @ts-expect-error minimal fake Supabase client
    return analyseMaterials({ client, owner: 'owner', subject: 'subject' }, ['doc'], true, pages);
  }
  const sentBody = () => JSON.parse(String(fetchMock.mock.calls[0][1]?.body));

  it('sends short labels with minimal thinking, saves a grounded draft and records token usage', async () => {
    fetchMock.mockResolvedValueOnce(reply(JSON.stringify({ topics: [topic('cells', ['s1', 's3']), topic('transport', ['s2'])], edges: [] })));
    const fake = fakeClient();
    await run(fake.client);
    const body = sentBody();
    expect(body).toMatchObject({ max_tokens: 2800, reasoning_effort: 'low' });
    expect(JSON.parse(body.messages[1].content).sources.map((source: { id: string }) => source.id)).toEqual(['s1', 's2', 's3']);
    const [saved] = fake.finishes();
    expect(saved.p_failure).toBeNull();
    expect((saved.p_draft as { topics: { sources: string[] }[] }).topics.map(item => item.sources)).toEqual([[chunkIds[0], chunkIds[2]], [chunkIds[1]]]);
    expect(saved.p_usage).toMatchObject({ completion_tokens: 400, finish_reason: 'stop', completion_tokens_details: { reasoning_tokens: 0 } });
    expect(logs.join('\n')).toContain('outcome=review finish=stop completion_tokens=400 reasoning_tokens=0');
  });

  it('records truncated output with its token usage and never accepts partial JSON', async () => {
    fetchMock.mockResolvedValueOnce(reply('{"topics":[{"key":"cells"', 'length', { prompt_tokens: 900, completion_tokens: 2800, total_tokens: 3700, completion_tokens_details: { reasoning_tokens: 2100 } }));
    const fake = fakeClient();
    await run(fake.client);
    const [saved] = fake.finishes();
    expect(saved).toMatchObject({ p_failure: 'truncated', p_draft: null, p_usage: { completion_tokens: 2800, finish_reason: 'length' } });
    expect(logs.join('\n')).toContain('outcome=truncated finish=length completion_tokens=2800 reasoning_tokens=2100');
    expect(logs.join('\n')).not.toContain(secretText);
  });

  it.each([
    ['an unknown source label', JSON.stringify({ topics: [topic('cells', ['s9'])], edges: [] }), 'sources'],
    ['invalid JSON', '{not json', 'invalid_json'],
    ['a response that breaks the schema', JSON.stringify({ topics: Array.from({ length: 9 }, (_, i) => topic(`t${i}`, ['s1'])), edges: [] }), 'schema'],
    ['a relationship to a missing topic', JSON.stringify({ topics: [topic('cells', ['s1'])], edges: [{ source: 'cells', target: 'ghost', kind: 'related', reason: 'x' }] }), 'schema'],
  ])('records %s precisely and saves no topics', async (_label, content, failure) => {
    fetchMock.mockResolvedValueOnce(reply(content));
    const fake = fakeClient();
    await run(fake.client);
    expect(fake.finishes()[0]).toMatchObject({ p_failure: failure, p_draft: null });
  });

  it('releases a reservation only when the request provably never left the server', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed', { cause: Object.assign(new Error('dns'), { code: 'ENOTFOUND' }) }));
    const unsent = fakeClient();
    await run(unsent.client);
    expect(unsent.finishes()[0]).toMatchObject({ p_failure: 'not_sent' });

    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed', { cause: Object.assign(new Error('reset'), { code: 'ECONNRESET' }) }));
    const uncertain = fakeClient();
    await run(uncertain.client);
    expect(uncertain.finishes()[0]).toMatchObject({ p_failure: 'unavailable' });

    fetchMock.mockResolvedValueOnce(Response.json({ error: { message: 'private detail', code: 'invalid_request', param: 'reasoning_effort' } }, { status: 400 }));
    const rejected = fakeClient();
    await run(rejected.client);
    expect(rejected.finishes()[0]).toMatchObject({ p_failure: 'unavailable' });
    expect(logs.join('\n')).toContain('transport=http_400 provider=invalid_request/reasoning_effort');
    expect(logs.join('\n')).not.toContain('private detail');

    fetchMock.mockResolvedValueOnce(Response.json({ error: { message: 'slow down' } }, { status: 429 }));
    const limited = fakeClient();
    await run(limited.client);
    expect(limited.finishes()[0]).toMatchObject({ p_failure: 'rate_limit' });
  });

  it('reports the limit reason and next available time without calling the provider', async () => {
    const availableAt = '2026-12-12T02:34:00+00:00';
    await expect(run(fakeClient({ reserve: { state: 'limit', reason: 'daily', available_at: availableAt } }).client))
      .rejects.toMatchObject({ status: 429, reason: 'daily', availableAt, message: 'Analysis limit reached.' });
    await expect(run(fakeClient({ reserve: { state: 'limit', reason: 'cooldown', available_at: availableAt } }).client))
      .rejects.toMatchObject({ reason: 'cooldown', message: 'Please wait a minute before requesting another analysis.' });
    await expect(run(fakeClient({ reserve: { state: 'limit' } }).client)).rejects.toMatchObject({ reason: 'unknown', availableAt: null });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('falls back to the original failure codes on a database without the allowance migration', async () => {
    fetchMock.mockResolvedValueOnce(reply('{"topics":[', 'length'));
    const fake = fakeClient({ finishErrors: [{ code: '23514' }] });
    await run(fake.client);
    expect(fake.finishes().map(args => args.p_failure)).toEqual(['truncated', 'invalid']);
  });

  it('reports a persistence failure instead of claiming success', async () => {
    fetchMock.mockResolvedValueOnce(reply(JSON.stringify({ topics: [topic('cells', ['s1'])], edges: [] })));
    await expect(run(fakeClient({ finishErrors: [{ code: 'XX000' }] }).client)).rejects.toMatchObject({ status: 503 });
    expect(logs.join('\n')).toContain('outcome=persistence_failed');
  });
});
