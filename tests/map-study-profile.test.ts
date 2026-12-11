import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describeRelationship, relationshipChanges, relationshipChangesError, type Relationship } from '../src/lib/graph';
import { activityByDate, learningEvents, localDay } from '../src/lib/activity/events';
import { activityCalendar } from '../src/lib/activity-calendar';
import { fromKey } from '../src/lib/demo';
import { MasteryBadge, MasteryLegend, SubjectMasteryList } from '../src/components/mastery-view';
import { SubjectTabs } from '../src/components/subject-tabs';
import { StudyHead, TopicList } from '../src/components/study-layout';
import { nodeMastery, nodeMeta } from '../src/components/knowledge-map';
import type { Topic } from '../src/lib/graph';
import type { TopicMasteryDetail } from '../src/lib/mastery/engine';

vi.mock('server-only', () => ({}));

const ids = { a: '00000000-0000-4000-8000-00000000000a', b: '00000000-0000-4000-8000-00000000000b', c: '00000000-0000-4000-8000-00000000000c', x: '00000000-0000-4000-8000-0000000000ff' };
const topics = [{ id: ids.a }, { id: ids.b }, { id: ids.c }];
const e1 = '00000000-0000-4000-8000-0000000000e1';
const e2 = '00000000-0000-4000-8000-0000000000e2';
const edges: Relationship[] = [
  { id: e1, source: ids.a, target: ids.b, kind: 'prerequisite' },
  { id: e2, source: ids.a, target: ids.c, kind: 'related' },
];

describe('relationship edit sessions', () => {
  it('diffs a draft into removals and additions, and an edit replaces the record', () => {
    const reversed = [{ id: 'new', source: ids.b, target: ids.a, kind: 'prerequisite' as const }, edges[1]];
    expect(relationshipChanges(edges, reversed)).toEqual({ remove: [e1], add: [{ source: ids.b, target: ids.a, kind: 'prerequisite' }] });
    expect(relationshipChanges(edges, edges)).toEqual({ remove: [], add: [] });
  });

  it('accepts reversal and type changes because removals are applied first', () => {
    expect(relationshipChangesError({ topics, edges }, { remove: [e1], add: [{ source: ids.b, target: ids.a, kind: 'prerequisite' }] })).toBe('');
    expect(relationshipChangesError({ topics, edges }, { remove: [e1], add: [{ source: ids.a, target: ids.b, kind: 'related' }] })).toBe('');
  });

  it('rejects self-links, duplicates, cycles, unknown or other-subject topics and stale removals', () => {
    expect(relationshipChangesError({ topics, edges }, { remove: [], add: [{ source: ids.a, target: ids.a, kind: 'related' }] })).toBe('A topic cannot connect to itself.');
    expect(relationshipChangesError({ topics, edges }, { remove: [], add: [{ source: ids.c, target: ids.a, kind: 'related' }] })).toBe('This relationship already exists.');
    expect(relationshipChangesError({ topics, edges }, { remove: [], add: [{ source: ids.b, target: ids.a, kind: 'prerequisite' }] })).toBe('This prerequisite would create a cycle.');
    // A cycle formed only by two additions in the same session is still caught.
    expect(relationshipChangesError({ topics, edges }, { remove: [], add: [{ source: ids.b, target: ids.c, kind: 'prerequisite' }, { source: ids.c, target: ids.a, kind: 'prerequisite' }] })).toBe('This prerequisite would create a cycle.');
    expect(relationshipChangesError({ topics, edges }, { remove: [], add: [{ source: ids.a, target: ids.x, kind: 'related' }] })).toBe('Choose two existing topics.');
    expect(relationshipChangesError({ topics, edges }, { remove: [ids.x], add: [] })).toMatch(/already been removed/);
  });

  it('describes direction for prerequisites and none for related topics', () => {
    const title = (id: string) => ({ [ids.a]: 'Cells', [ids.b]: 'Respiration', [ids.c]: 'DNA' })[id] ?? '';
    expect(describeRelationship(edges[0], title)).toBe('Cells is a prerequisite for Respiration');
    expect(describeRelationship(edges[1], title)).toBe('Cells and DNA are related');
  });
});

// Fake Supabase client for the server action: records writes and serves this owner's topics and edges only.
function fakeClient(options: { failInsert?: boolean } = {}) {
  const writes: { table: string; op: string; payload?: unknown; filters: [string, unknown][] }[] = [];
  const rows: Record<string, unknown[]> = {
    topics: topics.map(topic => ({ ...topic })),
    topic_edges: edges.map(edge => ({ id: edge.id, source_id: edge.source, target_id: edge.target, kind: edge.kind })),
  };
  const builder = (table: string) => {
    const state = { op: 'select', payload: undefined as unknown, filters: [] as [string, unknown][] };
    const query = {
      select: () => query, returns: () => query,
      eq: (column: string, value: unknown) => { state.filters.push([column, value]); return query; },
      in: (column: string, value: unknown) => { state.filters.push([column, value]); return query; },
      delete: () => { state.op = 'delete'; return query; },
      insert: (payload: unknown) => { state.op = 'insert'; state.payload = payload; writes.push({ table, op: 'insert', payload, filters: state.filters }); return Promise.resolve({ error: options.failInsert && writes.filter(item => item.op === 'insert').length === 1 ? { code: '23514' } : null }); },
      then: (resolve: (value: unknown) => void) => {
        if (state.op === 'delete') { writes.push({ table, op: 'delete', filters: state.filters }); const removing = state.filters.find(([column]) => column === 'id')?.[1] as string[]; return resolve({ data: removing.map(id => ({ id })), error: null }); }
        return resolve({ data: rows[table], error: null });
      },
    };
    return query;
  };
  return { client: { from: builder }, writes };
}
const account = vi.hoisted(() => ({ current: undefined as unknown }));
vi.mock('@/lib/account-identity', () => ({ requireAccount: async () => account.current }));
vi.mock('next/cache', () => ({ revalidatePath: () => {} }));
vi.mock('next/navigation', () => ({ redirect: () => {} }));

describe('savePersonalRelationships', () => {
  const owner = 'a1000000-0000-4000-8000-000000000001';
  const subject = '00000000-0000-4000-8000-0000000000aa';
  beforeEach(() => vi.resetModules());

  it('removes then adds, always scoped to the signed-in owner and subject', async () => {
    const fake = fakeClient();
    account.current = { client: fake.client, user: { id: owner } };
    const { savePersonalRelationships } = await import('../src/app/personal/actions');
    const result = await savePersonalRelationships(subject, { remove: [e1], add: [{ source: ids.b, target: ids.a, kind: 'prerequisite' }] });
    expect(result).toEqual({ saved: true });
    expect(fake.writes.map(write => `${write.op}:${write.table}`)).toEqual(['delete:topic_edges', 'insert:topic_edges']);
    expect(fake.writes[0].filters).toEqual(expect.arrayContaining([['owner_id', owner], ['subject_id', subject]]));
    expect(fake.writes[1].payload).toEqual([{ subject_id: subject, source_id: ids.b, target_id: ids.a, kind: 'prerequisite' }]);
    // No topic is ever deleted by a relationship edit.
    expect(fake.writes.some(write => write.table === 'topics')).toBe(false);
  });

  it('writes nothing for an invalid session or malformed input', async () => {
    const fake = fakeClient();
    account.current = { client: fake.client, user: { id: owner } };
    const { savePersonalRelationships } = await import('../src/app/personal/actions');
    expect((await savePersonalRelationships(subject, { remove: [], add: [{ source: ids.b, target: ids.a, kind: 'prerequisite' }] })).error).toBe('This prerequisite would create a cycle.');
    expect((await savePersonalRelationships('not-a-subject', { remove: [], add: [{ source: ids.b, target: ids.c, kind: 'related' }] })).error).toBeTruthy();
    expect((await savePersonalRelationships(subject, { remove: [], add: [] })).error).toBeTruthy();
    expect(fake.writes).toEqual([]);
  });

  it('restores removed relationships when the additions are refused', async () => {
    const fake = fakeClient({ failInsert: true });
    account.current = { client: fake.client, user: { id: owner } };
    const { savePersonalRelationships } = await import('../src/app/personal/actions');
    const result = await savePersonalRelationships(subject, { remove: [e1], add: [{ source: ids.b, target: ids.a, kind: 'prerequisite' }] });
    expect(result.error).toBeTruthy();
    expect(fake.writes.at(-1)).toMatchObject({ op: 'insert', payload: [{ subject_id: subject, source_id: ids.a, target_id: ids.b, kind: 'prerequisite' }] });
  });
});

describe('mastery presentation', () => {
  const topic = (masteryView?: Partial<TopicMasteryDetail>, mastery: number | null = null): Topic => ({ id: 't', title: 'Cells', summary: '', subtopics: [], mastery, priority: 'Unrated', minutes: null, position: { x: 0, y: 0 }, masteryView: masteryView as TopicMasteryDetail });

  it('labels personal nodes from computed mastery only, with evidence beside a high estimate', () => {
    expect(nodeMeta(nodeMastery(topic(), true))).toBe('Not assessed');
    // A demo-looking mastery value on a personal topic is ignored without a computed view.
    expect(nodeMeta(nodeMastery(topic(undefined, 80), true))).toBe('Not assessed');
    expect(nodeMeta(nodeMastery(topic({ state: 'Strong', mastery: 100, confidence: 'Limited evidence' }), true))).toBe('100% · limited evidence');
    expect(nodeMastery(topic({ state: 'Needs attention', mastery: 23, confidence: 'Moderate evidence' }), true).state).toBe('Needs attention');
    expect(nodeMeta(nodeMastery(topic(undefined, 72), false))).toBe('72% · sample');
  });

  it('renders the state in text with a colour class, and the legend has a swatch per state', () => {
    const badge = renderToStaticMarkup(createElement(MasteryBadge, { state: 'Unassessed', mastery: null }));
    expect(badge).toContain('mastery-unassessed');
    expect(badge).toContain('Not assessed');
    expect(badge).not.toContain('0%');
    const legend = renderToStaticMarkup(createElement(MasteryLegend));
    for (const slug of ['unassessed', 'needs-attention', 'developing', 'progressing', 'strong']) expect(legend).toContain(`mastery-${slug}`);
    expect(legend.match(/mastery-swatch/g)).toHaveLength(5);
  });

  it('shows subject mastery with coverage, and no bar for an unassessed subject', () => {
    const html = renderToStaticMarkup(createElement(SubjectMasteryList, { subjects: [
      { id: 'bio', name: 'Biology', summary: { topics: 7, assessedTopics: 3, mastery: 47, label: '' } },
      { id: 'chem', name: 'Chemistry', summary: { topics: 4, assessedTopics: 0, mastery: null, label: '' } },
    ] }));
    expect(html).toContain('Developing · 47%');
    expect(html).toContain('3 of 7 topics assessed');
    expect(html).toContain('0 of 4 topics assessed');
    expect(html.match(/role="progressbar"/g)).toHaveLength(1);
  });
});

describe('Study subject tabs', () => {
  const subjects = [{ id: 'bio', name: 'Biology', colour: 'mint' as const }, { id: 'maths', name: 'Maths', colour: 'blue' as const }];
  it('renders links that keep the mode for the personal workspace and buttons for the demo', () => {
    const links = renderToStaticMarkup(createElement(SubjectTabs, { value: 'maths', subjects: subjects.map(item => ({ ...item, href: `/account/study?mode=free&subject=${item.id}` })) }));
    expect(links).toContain('aria-label="Subjects"');
    expect(links).toContain('aria-current="page" data-current="true" href="/account/study?mode=free&amp;subject=maths"');
    expect(links).toContain('href="/account/study?mode=free&amp;subject=maths"');
    const buttons = renderToStaticMarkup(createElement(SubjectTabs, { value: 'bio', subjects, onSelect: () => {} }));
    expect(buttons.match(/<button/g)).toHaveLength(2);
    expect(buttons).toContain('aria-pressed="true"');
    expect(renderToStaticMarkup(createElement(SubjectTabs, { value: '', subjects: [] }))).toBe('');
  });

  it('orders heading, subject tabs and mode switch identically, and lists topics compactly', () => {
    const head = renderToStaticMarkup(createElement(StudyHead, { tabs: createElement('nav', { id: 'tabs' }), switcher: createElement('div', { id: 'switch' }) }));
    expect(head.indexOf('<h1>Study</h1>')).toBeLessThan(head.indexOf('id="tabs"'));
    expect(head.indexOf('id="tabs"')).toBeLessThan(head.indexOf('id="switch"'));
    const list = renderToStaticMarkup(createElement(TopicList, { empty: 'None', items: [{ id: 't', title: 'Cells', current: true, href: '/account/study?topic=t' }] }));
    expect(list).toContain('aria-current="true"');
    expect(renderToStaticMarkup(createElement(TopicList, { empty: 'No topics yet.', items: [] }))).toContain('No topics yet.');
  });
});

describe('learning activity for the heatmap', () => {
  const sessions = [
    { id: 's1', subject_id: 'bio', topic_id: 't1', kind: 'notes' as const, completed_at: '2026-12-10T03:00:00Z' },
    { id: 's2', subject_id: 'bio', topic_id: 't1', kind: 'notes' as const, completed_at: null },
    { id: 's3', subject_id: 'bio', topic_id: 't1', kind: 'flashcards' as const, completed_at: '2026-12-10T04:00:00Z' },
    { id: 's4', subject_id: 'bio', topic_id: 't2', kind: 'flashcards' as const, completed_at: null },
    { id: 's5', subject_id: 'bio', topic_id: 't2', kind: 'flashcards' as const, completed_at: null },
  ];
  const reviews = [
    { session_id: 's3', reviewed_at: '2026-12-10T03:50:00Z' }, { session_id: 's3', reviewed_at: '2026-12-10T03:55:00Z' },
    { session_id: 's4', reviewed_at: '2026-12-10T15:30:00Z' }, { session_id: 's4', reviewed_at: '2026-12-10T16:30:00Z' },
  ];
  const attempts = [
    { id: 'a1', subject_id: 'bio', assessment_id: 'q', mode: 'practice' as const, submitted_at: '2026-12-11T01:00:00Z' },
    { id: 'a2', subject_id: 'bio', assessment_id: 'd', mode: 'diagnostic' as const, submitted_at: '2026-12-11T02:00:00Z' },
    { id: 'a3', subject_id: 'bio', assessment_id: 'q', mode: 'practice' as const, submitted_at: null },
  ];

  it('counts each completed session or submitted attempt once, never individual card ratings', () => {
    const events = learningEvents([...sessions, sessions[0]], reviews, attempts);
    expect(events.map(event => `${event.kind}:${event.id}`).sort()).toEqual(['Diagnostic:a2', 'Flashcards:s3', 'Flashcards:s4', 'Notes:s1', 'Quiz:a1']);
    expect(events.find(event => event.id === 's3')?.cards).toBe(2);
    // An unfinished flashcard session is dated by its last rating; one with no ratings is not activity.
    expect(events.find(event => event.id === 's4')?.at).toBe('2026-12-10T16:30:00Z');
  });

  it('places activity on the student’s local date', () => {
    expect(localDay('2026-12-10T16:30:00Z', 'Asia/Kuala_Lumpur')).toBe('2026-12-11');
    expect(localDay('2026-12-10T16:30:00Z', 'UTC')).toBe('2026-12-10');
    expect(localDay('2026-12-10T16:30:00Z', 'Not/AZone')).toBe('2026-12-10');
    const days = activityByDate(learningEvents(sessions, reviews, attempts), 'Asia/Kuala_Lumpur');
    expect(days.get('2026-12-10')).toMatchObject({ total: 2, breakdown: { Notes: 1, Flashcards: 1 }, cards: 2 });
    expect(days.get('2026-12-11')).toMatchObject({ total: 3, breakdown: { Flashcards: 1, Quiz: 1, Diagnostic: 1 } });
    expect([...days.keys()].sort()).toEqual(['2026-12-10', '2026-12-11']);
  });

  it('has no days for a student with no activity, and the calendar ends on the given date in Monday columns', () => {
    expect(activityByDate(learningEvents([], [], []), 'UTC').size).toBe(0);
    const calendar = activityCalendar('2026-12-11', 3);
    expect(calendar.weeks.at(-1)).toContain('2026-12-11');
    for (const week of calendar.weeks) expect(week.map(day => fromKey(day).getDay())).toEqual([1, 2, 3, 4, 5, 6, 0]);
  });
});
