import type { SupabaseClient } from '@supabase/supabase-js';

// A fake Supabase client for the gamification reads: records each table's owner filter and every RPC name.
export function gamificationFixture() {
  const filters: { table: string; owner: unknown }[] = [];
  const rpc: string[] = [];
  const rows: Record<string, unknown[]> = {
    resource_sessions: [{ id: 'n1', subject_id: 's1', topic_id: 't1', kind: 'notes', completed_at: new Date().toISOString() }],
    card_reviews: [], assessment_attempts: [], planned_sessions: [],
  };
  const from = (table: string) => {
    let owner: unknown;
    const query: Record<string, unknown> = {
      select: () => query, gte: () => query, not: () => query, returns: () => query,
      eq: (column: string, value: unknown) => { if (column === 'owner_id') owner = value; return query; },
      maybeSingle: () => { filters.push({ table, owner }); return Promise.resolve({ data: table === 'profiles' ? { timezone: 'UTC' } : null, error: null }); },
      then: (resolve: (value: unknown) => void) => { filters.push({ table, owner }); resolve({ data: rows[table] ?? [], count: (rows[table] ?? []).length, error: null }); },
    };
    return query;
  };
  const client = { from, rpc: (name: string) => { rpc.push(name); return Promise.resolve({ data: null, error: null }); } } as unknown as SupabaseClient;
  return { client, filters, rpc };
}
