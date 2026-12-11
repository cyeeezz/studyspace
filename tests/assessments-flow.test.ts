import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const owner = 'owner-a';
const subject = '99999999-9999-4999-8999-999999999999';
const topicA = 'aaaaaaaa-0000-4000-8000-000000000001', topicB = 'aaaaaaaa-0000-4000-8000-000000000002';
const chunkIds = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', '33333333-3333-4333-8333-333333333333'];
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

const tables = () => ({
  topics: [
    { id: topicA, owner_id: owner, subject_id: subject, title: 'Cell structure', summary: 'Organelles.', objectives: 'Describe organelles\nCompare cell types', parent_id: null },
    { id: topicB, owner_id: owner, subject_id: subject, title: 'Respiration', summary: 'Energy release.', objectives: 'Explain respiration', parent_id: null },
  ],
  topic_material_sources: [
    { owner_id: owner, subject_id: subject, topic_id: topicA, chunk_id: chunkIds[0] }, { owner_id: owner, subject_id: subject, topic_id: topicA, chunk_id: chunkIds[1] },
    { owner_id: owner, subject_id: subject, topic_id: topicB, chunk_id: chunkIds[2] },
  ],
  document_chunks: chunkIds.map((id, ordinal) => ({ id, owner_id: owner, subject_id: subject, document_id: 'doc', page_number: ordinal + 1, ordinal, content: `PASSAGE-${ordinal}`, documents: { title: 'Synthetic', status: 'ready' } })),
});
const reply = (content: string, finish = 'stop') => Response.json({ choices: [{ finish_reason: finish, message: { content } }], usage: { prompt_tokens: 10, completion_tokens: 200, total_tokens: 210, completion_tokens_details: { reasoning_tokens: 5 } } });
const blank = { options: [], correct: [], blanks: [], value: null, tolerance: null, units: [], model_answer: '', rubric: [], parts: [] };
const question = (index: number, topic = 't1', source = 's1') => ({ ...blank, topic, type: 'multiple-choice', skill: 'concept', sources: [source], difficulty: 'Medium',
  prompt: `Synthetic question ${index}?`, marks: 1, options: ['Right', 'Wrong one', 'Wrong two'], correct: [0], explanation: 'Because the passage says so.' });
const batch = (questions: object[]) => JSON.stringify({ questions });
const reserved = { data: { state: 'reserved', id: 'cccccccc-run', reservation: 'token' }, error: null };

describe('assessment generation with mocked inference', () => {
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
  const server = () => import('../src/lib/assessments/server');
  const rpc = (finish: unknown = { status: 'applied', assessment: 'assessment-id' }) => (name: string) => name === 'reserve_assessment_generation' ? reserved
    : name === 'finish_assessment_generation' ? { data: finish, error: null } : { data: null, error: null };
  const quiz = (count = 4, extra: object = {}) => ({ kind: 'quiz' as const, topics: [topicA], count, difficulty: 'Mixed' as const, formats: ['multiple-choice' as const], regenerate: false, ...extra });

  it('generates a one-topic quiz in one bounded request from that topic’s passages only', async () => {
    fetchMock.mockResolvedValueOnce(reply(batch([0, 1, 2, 3].map(index => question(index, 't1', index % 2 ? 's2' : 's1')))));
    const fake = fakeClient(tables(), rpc());
    const { generateAssessment } = await server();
    await expect(generateAssessment({ client: fake.client as never, owner, subject }, quiz())).resolves.toEqual({ status: 'applied', assessment: 'assessment-id' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(body).toMatchObject({ max_tokens: 3600, reasoning_effort: 'low', response_format: { type: 'json_schema' } });
    const envelope = JSON.parse(body.messages[1].content);
    expect(envelope.sources.map((source: { id: string; text: string }) => [source.id, source.text])).toEqual([['s1', 'PASSAGE-0'], ['s2', 'PASSAGE-1']]);
    expect(envelope.plan).toEqual([{ topic: 't1', questions: 4 }]);
    expect(envelope.written_limit).toBe(1);
    expect(envelope.recall_limit).toBe(1);
    expect(body.messages[0].content).toContain('Do not attribute content to a source inside the prompt');
    expect(envelope.topics[0]).toMatchObject({ id: 't1', title: 'Cell structure', objectives: ['Describe organelles', 'Compare cell types'], passages: ['s1', 's2'] });
    const reserve = fake.calls.find(call => call.name === 'reserve_assessment_generation')!.args;
    expect(reserve).toMatchObject({ p_kind: 'quiz', p_topics: [topicA], p_sources: [chunkIds[0], chunkIds[1]], p_repeat: false });
    const finish = fake.calls.find(call => call.name === 'finish_assessment_generation')!.args;
    expect(finish.p_failure).toBeNull();
    const draft = finish.p_draft as { title: string; questions: { topic_id: string; citations: { chunk_id: string }[] }[] };
    expect(draft.title).toBe('Cell structure quiz');
    expect(draft.questions).toHaveLength(4);
    expect(draft.questions[1].citations).toEqual([{ ordinal: 1, chunk_id: chunkIds[1] }]);
    expect(finish.p_usage).toMatchObject({ completion_tokens: 200, requests: 1 });
    for (const query of fake.queries) {
      expect(query.filters).toContainEqual(['eq', 'owner_id', owner]);
      expect(query.filters).toContainEqual(['eq', 'subject_id', subject]);
    }
  });

  it('splits a ten-question quiz into two requests and asks the second to avoid earlier questions', async () => {
    fetchMock.mockResolvedValueOnce(reply(batch([0, 1, 2, 3, 4, 5].map(index => question(index)))))
      .mockResolvedValueOnce(reply(batch([6, 7, 8, 9].map(index => question(index)))));
    const fake = fakeClient(tables(), rpc());
    const { generateAssessment } = await server();
    await generateAssessment({ client: fake.client as never, owner, subject }, quiz(10));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const second = JSON.parse(JSON.parse(String(fetchMock.mock.calls[1][1]?.body)).messages[1].content);
    expect(second.plan).toEqual([{ topic: 't1', questions: 4 }]);
    expect(second.avoid).toEqual([0, 1, 2, 3, 4, 5].map(index => `Synthetic question ${index}?`));
    const finish = fake.calls.find(call => call.name === 'finish_assessment_generation')!.args;
    expect((finish.p_draft as { questions: unknown[] }).questions).toHaveLength(10);
    expect(finish.p_usage).toMatchObject({ completion_tokens: 400, requests: 2 });
  });

  it('saves nothing and reports the incomplete part when a later batch repeats a question', async () => {
    fetchMock.mockResolvedValueOnce(reply(batch([0, 1, 2, 3, 4, 5].map(index => question(index)))))
      .mockResolvedValueOnce(reply(batch([0, 7, 8, 9].map(index => question(index)))));
    const fake = fakeClient(tables(), rpc({ status: 'failed' }));
    const { generateAssessment } = await server();
    await expect(generateAssessment({ client: fake.client as never, owner, subject }, quiz(10))).rejects.toThrow(/Duplicate questions.*nothing was saved\. Part 2 of 2/);
    const finish = fake.calls.find(call => call.name === 'finish_assessment_generation')!.args;
    expect(finish).toMatchObject({ p_draft: null, p_failure: 'schema' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('records truncation and does not retry', async () => {
    fetchMock.mockResolvedValueOnce(reply('{"questions":[', 'length'));
    const fake = fakeClient(tables(), rpc({ status: 'failed' }));
    const { generateAssessment } = await server();
    await expect(generateAssessment({ client: fake.client as never, owner, subject }, quiz())).rejects.toThrow(/incomplete/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fake.calls.find(call => call.name === 'finish_assessment_generation')!.args).toMatchObject({ p_draft: null, p_failure: 'truncated' });
  });

  it('covers every diagnostic topic and rejects output that leaves one out', async () => {
    const diagnostic = { kind: 'diagnostic' as const, topics: [topicA, topicB], count: 4, difficulty: 'Mixed' as const, formats: ['multiple-choice' as const], regenerate: false };
    fetchMock.mockResolvedValueOnce(reply(batch([question(0), question(1), question(2, 't2', 's3'), question(3, 't2', 's3')])));
    const ok = fakeClient(tables(), rpc());
    const { generateAssessment } = await server();
    await generateAssessment({ client: ok.client as never, owner, subject }, diagnostic);
    const envelope = JSON.parse(JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).messages[1].content);
    expect(envelope.plan).toEqual([{ topic: 't1', questions: 2 }, { topic: 't2', questions: 2 }]);
    expect(envelope.topics.map((topic: { passages: string[] }) => topic.passages)).toEqual([['s1', 's2'], ['s3']]);
    expect(ok.calls.find(call => call.name === 'reserve_assessment_generation')!.args).toMatchObject({ p_kind: 'diagnostic', p_topics: [topicA, topicB] });

    fetchMock.mockResolvedValueOnce(reply(batch([question(0), question(1), question(2), question(3)])));
    const bad = fakeClient(tables(), rpc({ status: 'failed' }));
    await expect(generateAssessment({ client: bad.client as never, owner, subject }, diagnostic)).rejects.toThrow();
    expect(bad.calls.find(call => call.name === 'finish_assessment_generation')!.args).toMatchObject({ p_draft: null, p_failure: 'coverage' });
  });

  it('reuses an existing assessment and sends nothing when the selection is unchanged', async () => {
    const fake = fakeClient(tables(), name => name === 'reserve_assessment_generation' ? { data: { state: 'existing', assessment: 'saved-id' }, error: null } : { data: null, error: null });
    const { generateAssessment } = await server();
    await expect(generateAssessment({ client: fake.client as never, owner, subject }, quiz())).resolves.toEqual({ status: 'existing', assessment: 'saved-id' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuses before any request when paused, limited or without linked material', async () => {
    const { generateAssessment } = await server();
    const limited = fakeClient(tables(), name => name === 'reserve_assessment_generation' ? { data: { state: 'limit', reason: 'daily', available_at: '2026-12-12T09:00:00Z' }, error: null } : { data: null, error: null });
    await expect(generateAssessment({ client: limited.client as never, owner, subject }, quiz())).rejects.toMatchObject({ status: 429, details: { limit: 'daily' } });
    const noSources = tables();
    noSources.topic_material_sources = noSources.topic_material_sources.filter(row => row.topic_id !== topicB);
    const empty = fakeClient(noSources, rpc());
    await expect(generateAssessment({ client: empty.client as never, owner, subject }, { ...quiz(), topics: [topicB] })).rejects.toMatchObject({ status: 422 });
    expect(empty.calls).toHaveLength(0);
    vi.stubEnv('STUDYSPACE_TOPIC_ANALYSIS_ENABLED', '0');
    await expect(generateAssessment({ client: empty.client as never, owner, subject }, quiz())).rejects.toMatchObject({ status: 503 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reads attempts and saved assessments without calling the AI service', async () => {
    const data = {
      ...tables(),
      assessment_attempts: [{ id: 'att', owner_id: owner, subject_id: subject, assessment_id: 'a1', version_id: 'v1', mode: 'practice', started_at: '2026-12-11T10:00:00Z', submitted_at: null, summary: null }],
      assessments: [{ id: 'a1', owner_id: owner, subject_id: subject, kind: 'quiz', title: 'Cell structure quiz', created_at: '2026-12-11T09:00:00Z', current_version: 1, archived_at: null }],
      assessment_versions: [{ id: 'v1', owner_id: owner, subject_id: subject, assessment_id: 'a1', version: 1 }],
      assessment_topics: [{ owner_id: owner, subject_id: subject, assessment_id: 'a1', topic_id: topicA }],
      assessment_questions: [{ id: 'q1', owner_id: owner, subject_id: subject, version_id: 'v1', position: 0, topic_id: topicA, topic_title: 'Cell structure', type: 'boolean', difficulty: 'Easy', skill: 'recall', prompt: 'Synthetic?', marks: 1, content: { options: [] } }],
      assessment_answers: [{ owner_id: owner, subject_id: subject, attempt_id: 'att', question_id: 'q1', part: 'main', response: 'true', status: 'saved', marks: null, max_marks: 1, checked_at: null }],
      assessment_citations: [], resources: [{ owner_id: owner, subject_id: subject, topic_id: topicA, kind: 'notes' }],
    };
    const fake = fakeClient(data, name => name === 'review_assessment_attempt' ? { data: {}, error: null } : name === 'resource_generation_allowance' ? { data: { limit: 8, used: 2, available_at: null }, error: null } : { data: null, error: null });
    const { readAttempt, listAssessments } = await server();
    const view = await readAttempt({ client: fake.client as never, owner, subject }, 'att');
    expect(view).toMatchObject({ attempt: { mode: 'practice', submittedAt: null }, keys: {}, answers: [{ question: 'q1', response: 'true', status: 'saved' }], topics: [{ id: topicA, hasNotes: true, hasCards: false }] });
    const list = await listAssessments({ client: fake.client as never, owner, subject }, { topic: topicA, kind: 'quiz' });
    expect(list.assessments[0]).toMatchObject({ id: 'a1', questionCount: 1, marks: 1, openAttempt: 'att', lastAttempt: null });
    expect(list.topics).toEqual([{ id: topicA, title: 'Cell structure', sourceCount: 2 }, { id: topicB, title: 'Respiration', sourceCount: 1 }]);
    expect(fetchMock).not.toHaveBeenCalled();
    for (const query of fake.queries) expect(query.filters).toContainEqual(['eq', 'owner_id', owner]);
  });
});
