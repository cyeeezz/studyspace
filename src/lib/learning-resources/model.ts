import { z } from 'zod';

export const resourceKinds = ['notes', 'flashcards'] as const;
export type ResourceKind = typeof resourceKinds[number];
export const recallRatings = ['again', 'hard', 'good', 'easy'] as const;
export type RecallRating = typeof recallRatings[number];

// Notes need more room than cards; both stay inside the inference client's 4,096-token ceiling.
export const resourceLimits = {
  sourceChunks: 12, sourceCharacters: 14_000, promptBytes: 24_000,
  notesTokens: 3_600, cardsTokens: 2_400, minCards: 4, maxCards: 16, deckCards: 200,
  notesCharacters: 60_000, front: 500, back: 1_500,
} as const;

const label = z.string().regex(/^s[1-9][0-9]?$/);
// Every field is required (lists may be empty), so any response that passes the schema converts without
// conditional checks. An earlier flat block format with optional fields let valid output omit a field the
// converter needed, which rejected otherwise usable notes.
const text = (max: number) => z.string().trim().min(1).max(max);
export const notesModelSchema = z.strictObject({
  overview: text(600),
  sections: z.array(z.strictObject({
    heading: text(80),
    explanation: z.array(text(900)).min(1).max(4),
    key_points: z.array(text(260)).max(8),
    definitions: z.array(z.strictObject({ term: text(80), meaning: text(320) })).max(6),
    steps: z.array(text(260)).max(8),
    formulas: z.array(z.strictObject({ expression: text(300), meaning: text(320) })).max(3),
    examples: z.array(text(500)).max(2),
    code: z.array(text(1200)).max(2),
    comparison: z.array(z.array(z.string().trim().max(120)).min(2).max(5)).max(8),
    sources: z.array(label).min(1).max(4),
  })).min(1).max(8),
  takeaways: z.array(text(220)).min(1).max(6),
});
export type NotesOutput = z.infer<typeof notesModelSchema>;

export const cardKinds = ['definition', 'concept', 'comparison', 'process', 'formula', 'application', 'cloze', 'reverse'] as const;
export const cardsModelSchema = z.strictObject({
  cards: z.array(z.strictObject({
    kind: z.enum(cardKinds),
    front: z.string().trim().min(3).max(300),
    back: z.string().trim().min(1).max(600),
    sources: z.array(label).min(1).max(3),
  })).min(resourceLimits.minCards).max(resourceLimits.maxCards),
});
export type CardsOutput = z.infer<typeof cardsModelSchema>;

export type Citation = { ordinal: number; chunk_id: string };
export type NotesDraft = { title: string; body: string; citations: Citation[] };
export type CardsDraft = { title: string; cards: { kind: string; front: string; back: string; citations: Citation[] }[]; citations?: never };

export class ResourceValidationError extends Error {}

// Numbers sources in order of first use, so notes read [1], [2]… and every marker maps to a validated chunk.
function citationMap(chunkIds: string[]) {
  const ordinals = new Map<string, number>();
  const cite = (labels: string[]) => labels.map(item => {
    const index = Number(item.slice(1)) - 1;
    const chunk = chunkIds[index];
    if (!chunk) throw new ResourceValidationError('Unknown source reference.');
    if (!ordinals.has(chunk)) ordinals.set(chunk, ordinals.size + 1);
    return ordinals.get(chunk)!;
  });
  return { cite, citations: () => [...ordinals].map(([chunk_id, ordinal]) => ({ ordinal, chunk_id })) };
}

const oneLine = (text: string) => text.replace(/\s*\n\s*/g, ' ').trim();
const cell = (text: string) => oneLine(text).replace(/\|/g, '/');

// Inline source labels such as "(s1, s2)" become the same [n] markers as the section sources; an unknown label is rejected.
const inlineLabels = /\s*[([]\s*s[1-9][0-9]?(?:\s*(?:,|;|&|and)\s*s[1-9][0-9]?)*\s*[)\]]/g;
function withMarkers(text: string, cite: (labels: string[]) => number[]) {
  return oneLine(text).replace(inlineLabels, group => ` ${[...new Set(cite(group.match(/s[1-9][0-9]?/g) ?? []))].map(n => `[${n}]`).join(' ')}`);
}

export function notesDraft(title: string, output: NotesOutput, chunkIds: string[]): NotesDraft {
  const { cite, citations } = citationMap(chunkIds);
  const prose = (text: string) => withMarkers(text, cite);
  const lines = ['## Overview', '', prose(output.overview), ''];
  for (const section of output.sections) {
    const markers = [...new Set(cite(section.sources))].map(n => `[${n}]`).join(' ');
    lines.push(`## ${oneLine(section.heading)}`, '');
    for (const paragraph of section.explanation) lines.push(prose(paragraph), '');
    if (section.definitions.length) { for (const item of section.definitions) lines.push(`- **${oneLine(item.term)}**: ${prose(item.meaning)}`); lines.push(''); }
    if (section.key_points.length) { for (const item of section.key_points) lines.push(`- ${prose(item)}`); lines.push(''); }
    if (section.steps.length) { section.steps.forEach((item, index) => lines.push(`${index + 1}. ${prose(item)}`)); lines.push(''); }
    for (const formula of section.formulas) lines.push('$$', formula.expression.trim(), '$$', '', prose(formula.meaning), '');
    for (const example of section.examples) lines.push(`> **Example:** ${prose(example)}`, '');
    for (const code of section.code) lines.push('```', code.replace(/```/g, "'''"), '```', '');
    const rows = section.comparison.filter(row => row.some(cell => cell.trim()));
    if (rows.length >= 2) {
      // Short rows are padded and extra cells folded into the last column, so no table content is lost.
      const width = rows[0].length;
      const fit = (row: string[]) => row.length > width ? [...row.slice(0, width - 1), row.slice(width - 1).join(' / ')] : [...row, ...Array(width - row.length).fill('')];
      lines.push(`| ${rows[0].map(cell).join(' | ')} |`, `| ${rows[0].map(() => '---').join(' | ')} |`, ...rows.slice(1).map(row => `| ${fit(row).map(text => cell(prose(text))).join(' | ')} |`), '');
    }
    lines.push(`Sources: ${markers}`, '');
  }
  lines.push('## Key takeaways', '', ...output.takeaways.map(item => `- ${prose(item)}`));
  const body = lines.join('\n').trim();
  if (body.length > resourceLimits.notesCharacters) throw new ResourceValidationError('The notes are too long.');
  return { title, body, citations: citations() };
}

const normal = (text: string) => text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export function cardsDraft(title: string, output: CardsOutput, chunkIds: string[]): CardsDraft {
  const seen = new Set<string>();
  const cards = output.cards.map(card => {
    const key = normal(card.front);
    if (seen.has(key)) throw new ResourceValidationError('Duplicate flashcards.');
    seen.add(key);
    if (card.kind === 'cloze' && !/_{3,}/.test(card.front)) throw new ResourceValidationError('A cloze card has no blank.');
    if (normal(card.back) === key) throw new ResourceValidationError('A flashcard answer repeats its question.');
    // Each card numbers its own sources from 1.
    const { cite, citations } = citationMap(chunkIds);
    cite(card.sources);
    return { kind: card.kind, front: card.front, back: card.back, citations: citations() };
  });
  return { title, cards };
}

export const generateSchema = z.strictObject({ topic: z.uuid(), kind: z.enum(resourceKinds), regenerate: z.boolean().default(false) });
export const notesEditSchema = z.strictObject({ resource: z.uuid(), baseVersion: z.number().int().min(1), body: z.string().trim().min(1).max(resourceLimits.notesCharacters) });
export const cardEditSchema = z.strictObject({
  resource: z.uuid(), card: z.uuid().nullable(),
  front: z.string().trim().min(1).max(resourceLimits.front), back: z.string().trim().min(1).max(resourceLimits.back),
});
export const reviewSchema = z.strictObject({ session: z.uuid(), card: z.uuid(), rating: z.enum(recallRatings), request: z.uuid() });

export type SourceView = { ordinal: number; title: string; location: string; removed: boolean; href?: string };
export type CardView = { id: string; kind: string; front: string; back: string; origin: string; sources: SourceView[] };
export type DraftView = { run: string; title: string; body?: string; cards?: { front: string; back: string }[]; createdAt: string };
export type NotesView = { resource: string; title: string; version: number; origin: string; updatedAt: string; body: string; sources: SourceView[]; draft: DraftView | null; sessionCompleted: boolean };
export type DeckView = {
  resource: string; title: string; version: number; updatedAt: string; cards: CardView[]; draft: DraftView | null;
  session: { id: string; ratings: Record<string, RecallRating>; completed: boolean } | null; completedSessions: number;
};
export type TopicResources = {
  topic: { id: string; title: string; summary: string; objectives: string };
  sourceCount: number; notes: NotesView | null; deck: DeckView | null;
  allowance: { limit: number; used: number; availableAt: string | null } | null;
};
