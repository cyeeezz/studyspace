import { describe, expect, it, vi } from 'vitest';
import type { WorkspaceData } from '../src/lib/personal-workspace';

vi.mock('server-only', () => ({}));
// Planning must never reach the inference client.
vi.mock('../src/lib/inference/server', () => { throw new Error('Inference imported by the planner'); });

const owner = 'a1000000-0000-4000-8000-000000000001';
const today = new Date().toISOString().slice(0, 10);
const data: WorkspaceData = {
  profile: { display_name: 'A', timezone: 'UTC', appearance: 'system', onboarding_step: 8 },
  preferences: { weekday_minutes: [60, 60, 60, 60, 60, 60, 60], weekly_limit: 0, session_minutes: 25 }, hasPreferences: true,
  subjects: [{ id: 's1', name: 'Biology', colour: 'mint' }],
  exams: [], edges: [],
  topics: [{ id: 't1', subject_id: 's1', title: 'Cells', summary: '', objectives: '', parent_id: null, difficulty: null, position_x: null, position_y: null }],
};

// A fake Supabase client: records every query's filters and RPC calls, stores the plan the RPC saves.
function fakeClient(options: { missing?: boolean } = {}) {
  const state = { plan: null as null | Record<string, unknown>, sessions: [] as Record<string, unknown>[], rpc: [] as { name: string; args?: Record<string, unknown> }[], filters: [] as { table: string; owner: unknown }[] };
  const rows: Record<string, () => unknown[]> = {
    planned_sessions: () => state.sessions, resources: () => [{ topic_id: 't1', kind: 'notes' }], topic_material_sources: () => [{ topic_id: 't1' }],
    assessment_topics: () => [], assessments: () => [], resource_sessions: () => [],
  };
  const from = (table: string) => {
    let ownerFilter: unknown;
    const query: Record<string, unknown> = {
      select: () => query, gte: () => query, order: () => query, not: () => query, is: () => query, returns: () => query,
      eq: (column: string, value: unknown) => { if (column === 'owner_id') ownerFilter = value; return query; },
      maybeSingle: () => { state.filters.push({ table, owner: ownerFilter }); return Promise.resolve({ data: state.plan, error: null }); },
      then: (resolve: (value: unknown) => void) => { state.filters.push({ table, owner: ownerFilter }); resolve({ data: rows[table]?.() ?? [], error: null }); },
    };
    return query;
  };
  const rpc = (name: string, args?: Record<string, unknown>) => {
    state.rpc.push({ name, args });
    if (options.missing) return Promise.resolve({ data: null, error: { code: 'PGRST202' } });
    if (name === 'save_study_plan') {
      const revision = ((state.plan?.revision as number) ?? 0) + 1;
      state.plan = { revision, inputs_hash: args!.p_hash, parts: args!.p_parts, summary: args!.p_summary, horizon_start: args!.p_start, generated_at: 'now' };
      state.sessions = (args!.p_sessions as { subject: string; topic: string; date: string; minutes: number; activities: string[]; reason: string; detail: string }[])
        .map((session, index) => ({ id: `p${index}`, subject_id: session.subject, topic_id: session.topic, scheduled_date: session.date, minutes: session.minutes, activities: session.activities, done: [], status: 'planned', pinned: false, reason: session.reason, detail: session.detail }));
      return Promise.resolve({ data: revision, error: null });
    }
    return Promise.resolve({ data: null, error: null });
  };
  return { client: { from, rpc } as never, state };
}

describe('ensurePlan', () => {
  it('creates the first plan for an existing account, then leaves it alone on refresh', async () => {
    const { ensurePlan } = await import('../src/lib/planner/server');
    const fake = fakeClient();
    const first = await ensurePlan(fake.client, owner, data, null);
    expect(first.available).toBe(true);
    expect(fake.state.rpc.filter(call => call.name === 'save_study_plan')).toHaveLength(1);
    expect(first.sessions.length).toBeGreaterThan(0);
    expect(first.sessions[0]).toMatchObject({ topicId: 't1', activities: ['notes', 'quiz'], status: 'planned' });
    // Every table read is scoped to the signed-in owner.
    expect(fake.state.filters.every(entry => entry.owner === owner)).toBe(true);
    await ensurePlan(fake.client, owner, data, null);
    expect(fake.state.rpc.filter(call => call.name === 'save_study_plan')).toHaveLength(1);
    expect(fake.state.rpc.filter(call => call.name === 'sync_study_plan')).toHaveLength(2);
  });

  it('replans when an input changes, with a student-friendly reason, and on request', async () => {
    const { ensurePlan } = await import('../src/lib/planner/server');
    const fake = fakeClient();
    await ensurePlan(fake.client, owner, data, null);
    const changed = await ensurePlan(fake.client, owner, { ...data, exams: [{ id: 'e1', subject_id: 's1', title: 'Paper 1', exam_date: today, reminder_date: null }] }, null);
    expect(fake.state.rpc.filter(call => call.name === 'save_study_plan')).toHaveLength(2);
    expect(changed.change).toBe('Your plan was updated because your exam dates changed.');
    await ensurePlan(fake.client, owner, { ...data, exams: [{ id: 'e1', subject_id: 's1', title: 'Paper 1', exam_date: today, reminder_date: null }] }, null, { force: true });
    expect(fake.state.rpc.at(-1)).toMatchObject({ name: 'save_study_plan', args: { p_force: true } });
  });

  it('rebuilds a saved plan that has no sessions left when the planner would schedule some', async () => {
    const { ensurePlan } = await import('../src/lib/planner/server');
    const fake = fakeClient();
    await ensurePlan(fake.client, owner, data, null);
    fake.state.sessions = [];
    const repaired = await ensurePlan(fake.client, owner, data, null);
    expect(fake.state.rpc.filter(call => call.name === 'save_study_plan')).toHaveLength(2);
    expect(fake.state.rpc.at(-1)).toMatchObject({ args: { p_force: true } });
    expect(repaired.sessions.length).toBeGreaterThan(0);
  });

  it('reports planning as unavailable before the migration is applied, without writing anything', async () => {
    const { ensurePlan } = await import('../src/lib/planner/server');
    const fake = fakeClient({ missing: true });
    const plan = await ensurePlan(fake.client, owner, data, null);
    expect(plan.available).toBe(false);
    expect(fake.state.rpc.map(call => call.name)).toEqual(['sync_study_plan']);
  });
});
