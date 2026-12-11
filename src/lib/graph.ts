import type { Subject } from './demo';
import type { TopicMasteryDetail } from './mastery/engine';
import { learningResource } from './resources';

export type Topic = {
  id: string;
  title: string;
  lessonKey?: string;
  sources?: { id: string; title: string; location: string; href?: string }[];
  summary: string;
  subtopics: string[];
  mastery: number | null;
  // Personal workspace only: the computed mastery detail for the inspector.
  masteryView?: TopicMasteryDetail;
  priority: 'High' | 'Medium' | 'Low' | 'Unrated';
  minutes: number | null;
  position: { x: number; y: number };
};
export type RelationKind = 'prerequisite' | 'related';
export type Relationship = { id: string; source: string; target: string; kind: RelationKind };
export type SubjectGraph = { topics: Topic[]; edges: Relationship[] };
const concepts: Record<string, string[]> = {
  'Forces and motion': ['Net force', 'Acceleration', 'Newton’s second law'],
  'Work and energy': ['Work', 'Kinetic energy', 'Force direction'],
  'Linear search': ['Traversal', 'Zero-based indexing', 'O(n)'],
  'Binary search': ['Sorted lists', 'Search bounds', 'O(log n)'],
  'Cell structure': ['Nucleus', 'Ribosomes', 'Mitochondria'],
  'Cell membranes': ['Phospholipid bilayer', 'Transport proteins'],
  'Photosynthesis': ['Chlorophyll', 'Light energy', 'Sugars'],
  'Quadratic equations': ['Factorisation', 'Zero-product rule'],
  'Functions': ['Domain', 'Input and output', 'Substitution'],
  'Differentiation': ['Rate of change', 'Power rule'],
  'Memory and recall': ['Active retrieval', 'Spacing'],
  'Research methods': ['Independent variables', 'Dependent variables', 'Controls'],
  'Cognitive biases': ['Confirmation bias', 'Disconfirming evidence'],
};

export function seedGraph(subject: Subject): SubjectGraph {
  const topics = subject.topics.map((title, index): Topic => ({
    id: `${subject.id}-${index + 1}`, title,
    summary: learningResource(subject.id, `${subject.id}-${index + 1}`)?.objective ?? 'No sample summary yet.',
    subtopics: concepts[title] ?? [], mastery: subject.mastery === null ? null : Math.max(0, subject.mastery - index * 8),
    priority: index === 0 ? 'Medium' : index === 1 ? 'High' : 'Low', minutes: [20, 25, 15][index % 3],
    position: { x: index % 2 * 252, y: Math.floor(index / 2) * 117 + (index % 2) * 35 },
  }));
  const edges: Relationship[] = [];
  if (topics.length >= 2) {
    const [first, second] = subject.id === 'maths' ? [topics[1], topics[0]] : [topics[0], topics[1]];
    edges.push({ id: 'seed-prerequisite', source: first.id, target: second.id, kind: 'prerequisite' });
  }
  if (topics.length >= 3) {
    edges.push({ id: 'seed-related', source: topics[0].id, target: topics[2].id, kind: 'related' });
  }
  return { topics, edges };
}

type GraphShape = { topics: { id: string }[]; edges: Relationship[] };

export function relationshipError(graph: GraphShape, edge: Omit<Relationship, 'id'>) {
  if (!graph.topics.some(topic => topic.id === edge.source) || !graph.topics.some(topic => topic.id === edge.target)) return 'Choose two existing topics.';
  if (edge.source === edge.target) return 'A topic cannot connect to itself.';
  if (graph.edges.some(item => item.kind === edge.kind && ((item.source === edge.source && item.target === edge.target) || (edge.kind === 'related' && item.source === edge.target && item.target === edge.source)))) return 'This relationship already exists.';
  if (edge.kind !== 'prerequisite') return '';
  const pending = [edge.target];
  const visited = new Set<string>();
  while (pending.length) {
    const current = pending.pop()!;
    if (current === edge.source) return 'This prerequisite would create a cycle.';
    if (visited.has(current)) continue;
    visited.add(current);
    graph.edges.filter(item => item.kind === 'prerequisite' && item.source === current).forEach(item => pending.push(item.target));
  }
  return '';
}

// A relationship edit session is saved as one set of changes. An edited relationship gets a new id, so it is a
// removal of the old record plus an addition; topics are never touched.
export type RelationshipChanges = { remove: string[]; add: Omit<Relationship, 'id'>[] };

export function relationshipChanges(before: Relationship[], after: Relationship[]): RelationshipChanges {
  const original = new Set(before.map(edge => edge.id));
  const kept = new Set(after.map(edge => edge.id));
  return {
    remove: before.filter(edge => !kept.has(edge.id)).map(edge => edge.id),
    add: after.filter(edge => !original.has(edge.id)).map(({ source, target, kind }) => ({ source, target, kind })),
  };
}

// Checks the final graph: removals first, then each addition against everything kept or added before it.
export function relationshipChangesError(graph: GraphShape, changes: RelationshipChanges) {
  if (changes.remove.some(id => !graph.edges.some(edge => edge.id === id))) return 'A relationship has already been removed. Refresh the map and try again.';
  let edges = graph.edges.filter(edge => !changes.remove.includes(edge.id));
  for (const [index, edge] of changes.add.entries()) {
    const failure = relationshipError({ topics: graph.topics, edges }, edge);
    if (failure) return failure;
    edges = [...edges, { ...edge, id: `pending-${index}` }];
  }
  return '';
}

export function describeRelationship(edge: Omit<Relationship, 'id'>, titleOf: (id: string) => string) {
  return edge.kind === 'related' ? `${titleOf(edge.source)} and ${titleOf(edge.target)} are related` : `${titleOf(edge.source)} is a prerequisite for ${titleOf(edge.target)}`;
}
