import { z } from 'zod';

export const analysisLimits = { documents: 3, chunks: 18, sourceCharacters: 14000, promptBytes: 24000, outputTokens: 2800 } as const;
const key = z.string().regex(/^[a-z][a-z0-9_-]{0,23}$/);
const title = z.string().trim().min(1).max(80);
const edge = z.strictObject({
  source: key, target: key, kind: z.enum(['prerequisite', 'related', 'parent']),
});
const topicFields = {
  key, title, summary: z.string().trim().min(1).max(500),
  objectives: z.array(z.string().trim().min(1).max(160)).max(4),
  concepts: z.array(z.string().trim().min(1).max(70)).max(5),
  difficulty: z.number().int().min(1).max(5).nullable(),
};
const edges = z.array(edge.extend({ reason: z.string().trim().max(140) })).max(12);
export const generatedSchema = z.strictObject({
  topics: z.array(z.strictObject({ ...topicFields, sources: z.array(z.uuid()).min(1).max(4), existing: z.uuid().nullable() })).min(1).max(8),
  edges,
});
// The model cites short passage labels (s1, s2…) because copying long IDs exactly is error-prone.
// `existing` is only a hint (a short label such as e2): validateGrounding re-derives it from the caller's own topics.
export const modelSchema = z.strictObject({
  topics: z.array(z.strictObject({ ...topicFields, sources: z.array(z.string().regex(/^s[1-9][0-9]?$/)).min(1).max(4), existing: z.string().max(64).nullable() })).min(1).max(8),
  edges,
});
export const sourceLabel = (index: number) => `s${index + 1}`;
export const existingLabel = (index: number) => `e${index + 1}`;

// Maps short labels back to chunk IDs; an unknown label rejects the whole suggestion set.
export function resolveSourceLabels(draft: z.infer<typeof modelSchema>, chunkIds: string[], existing: ExistingTopic[]): GeneratedAnalysis {
  const lookup = new Map(chunkIds.map((id, index) => [sourceLabel(index), id]));
  const topics = draft.topics.map(topic => {
    const sources = topic.sources.map(label => lookup.get(label));
    if (sources.some(id => id === undefined)) throw new Error('Unknown source reference.');
    const hinted = existing.find((candidate, index) => existingLabel(index) === topic.existing || candidate.id === topic.existing);
    return { ...topic, sources: sources as string[], existing: hinted?.id ?? null };
  });
  return generatedSchema.parse({ topics, edges: draft.edges });
}
export const confirmationSchema = z.strictObject({
  run: z.uuid(),
  topics: z.array(z.strictObject({
    key, title, summary: z.string().max(2000), objectives: z.string().max(2000), target: z.uuid().nullable(), mergeInto: key.optional(),
  })).min(1).max(8),
  edges: z.array(edge).max(12),
});
const pageRange = z.strictObject({ from: z.number().int().min(1).max(1000), to: z.number().int().min(1).max(1000) })
  .refine(range => range.from <= range.to);
export const analysisRequestSchema = z.strictObject({
  documents: z.array(z.uuid()).min(1).max(analysisLimits.documents),
  repeat: z.boolean().default(false),
  // A page range analyses one part of a single long PDF; the full limits still apply to that part.
  pages: pageRange.optional(),
}).refine(request => !request.pages || request.documents.length === 1);
export type PagePart = { from: number; to: number; characters: number; fits: boolean };

// Groups consecutive pages into parts that each fit one analysis. Never splits or drops a page.
export function pageParts(chunks: { page_number: number | null; content: string }[]): PagePart[] {
  const pages = new Map<number, { characters: number; count: number }>();
  for (const chunk of chunks) {
    if (chunk.page_number === null) return [];
    const page = pages.get(chunk.page_number) ?? { characters: 0, count: 0 };
    pages.set(chunk.page_number, { characters: page.characters + chunk.content.length, count: page.count + 1 });
  }
  const parts: PagePart[] = [];
  let current: (PagePart & { count: number }) | undefined;
  for (const [number, page] of [...pages].sort(([a], [b]) => a - b)) {
    const fits = page.characters <= analysisLimits.sourceCharacters && page.count <= analysisLimits.chunks;
    if (current?.fits && fits && current.characters + page.characters <= analysisLimits.sourceCharacters && current.count + page.count <= analysisLimits.chunks) {
      current.to = number; current.characters += page.characters; current.count += page.count;
      continue;
    }
    if (current) parts.push({ from: current.from, to: current.to, characters: current.characters, fits: current.fits });
    current = { from: number, to: number, characters: page.characters, count: page.count, fits };
  }
  if (current) parts.push({ from: current.from, to: current.to, characters: current.characters, fits: current.fits });
  return parts;
}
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
