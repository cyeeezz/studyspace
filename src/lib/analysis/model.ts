import { z } from 'zod';

export const analysisLimits = { documents: 3, chunks: 18, sourceCharacters: 14000, promptBytes: 24000, outputTokens: 2800 } as const;
const key = z.string().regex(/^[a-z][a-z0-9_-]{0,23}$/);
const title = z.string().trim().min(1).max(80);
const edge = z.strictObject({
  source: key, target: key, kind: z.enum(['prerequisite', 'related', 'parent']),
});
export const generatedSchema = z.strictObject({
  topics: z.array(z.strictObject({
    key, title, summary: z.string().trim().min(1).max(500),
    objectives: z.array(z.string().trim().min(1).max(160)).max(4),
    concepts: z.array(z.string().trim().min(1).max(70)).max(5),
    difficulty: z.number().int().min(1).max(5).nullable(),
    sources: z.array(z.uuid()).min(1).max(4),
    existing: z.uuid().nullable(),
  })).min(1).max(8),
  edges: z.array(edge.extend({ reason: z.string().trim().max(140) })).max(12),
});
export const confirmationSchema = z.strictObject({
  run: z.uuid(),
  topics: z.array(z.strictObject({
    key, title, summary: z.string().max(2000), objectives: z.string().max(2000), target: z.uuid().nullable(), mergeInto: key.optional(),
  })).min(1).max(8),
  edges: z.array(edge).max(12),
});
export const analysisRequestSchema = z.strictObject({
  documents: z.array(z.uuid()).min(1).max(analysisLimits.documents),
  repeat: z.boolean().default(false),
});
export type GeneratedAnalysis = z.infer<typeof generatedSchema>;
export type Confirmation = z.infer<typeof confirmationSchema>;
export type SourceView = { id: string; title: string; location: string; text: string; href?: string };
export type AnalysisRun = {
  id: string; status: 'analysing' | 'review' | 'confirmed' | 'failed'; created_at: string;
  document_count: number; draft: GeneratedAnalysis | null; failure: string | null;
};
export type AnalysisAvailability = 'enabled' | 'paused' | 'unconfigured';
export type ExistingTopic = { id: string; title: string };

const equivalentTitle = (name: string) => name.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export function validateGrounding(draft: GeneratedAnalysis, chunkIds: Set<string>, existing: ExistingTopic[]) {
  const keys = new Set(draft.topics.map(topic => topic.key));
  const titles = new Set(draft.topics.map(topic => equivalentTitle(topic.title)));
  if (keys.size !== draft.topics.length || titles.size !== draft.topics.length) throw new Error('Duplicate topic suggestions.');
  for (const topic of draft.topics) {
    if (topic.sources.some(id => !chunkIds.has(id))) throw new Error('Unknown source reference.');
    topic.sources = [...new Set(topic.sources)];
    topic.existing = existing.find(candidate => equivalentTitle(candidate.title) === equivalentTitle(topic.title))?.id
      ?? existing.find(candidate => candidate.id === topic.existing)?.id ?? null;
  }
  const edges = new Set<string>();
  for (const edge of draft.edges) {
    if (!keys.has(edge.source) || !keys.has(edge.target) || edge.source === edge.target) throw new Error('Invalid relationship endpoints.');
    const identity = [edge.kind, ...(edge.kind === 'related' ? [edge.source, edge.target].sort() : [edge.source, edge.target])].join(':');
    if (edges.has(identity)) throw new Error('Duplicate relationship.');
    edges.add(identity);
  }
  return draft;
}
