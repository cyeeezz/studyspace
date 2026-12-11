import { analysisLimits, pageParts, type PagePart } from './model';

// Deterministic document structure from stored chunks: no model involved, so it is cheap and testable.
export type OutlineChunk = { page_number: number | null; start_offset: number; end_offset: number; content: string };
export type OutlineSection = { title: string; startPage: number | null; endPage: number | null; start: number; end: number };
export type DocumentOutline = { sections: OutlineSection[]; furniture: string[] };

// Labels that structure a section's content. They belong to a topic and are never topics themselves.
const structural = new Set([
  'learning objectives', 'objectives', 'learning outcomes', 'explanation', 'key points', 'key terms', 'key words',
  'keywords', 'key ideas', 'key facts', 'example', 'examples', 'worked example', 'worked examples', 'why this matters',
  'quick check', 'check your understanding', 'summary', 'recap', 'practice', 'practice questions', 'exercises',
  'questions', 'notes', 'note', 'definition', 'definitions', 'tip', 'tips', 'remember', 'contents', 'references',
]);
const minor = new Set(['a', 'an', 'the', 'of', 'in', 'on', 'and', 'or', 'for', 'to', 'with', 'by', 'at', 'from', 'vs', 'as', 'into', 'its']);
const pageNumber = /^(page\s*)?\d{1,4}(\s*(of|\/)\s*\d{1,4})?$/i;
const normal = (line: string) => line.toLowerCase().replace(/[:.\s]+$/, '').replace(/\s+/g, ' ').trim();

export const isStructuralLabel = (line: string) => structural.has(normal(line));

export function isHeading(line: string, previous: string | undefined) {
  const text = line.trim();
  const words = text.split(/\s+/);
  if (text.length < 3 || text.length > 70 || words.length > 9) return false;
  if (/^[●•▪‣◦\-–*·]/.test(text) || /[.,;:!?]$/.test(text) || text.includes('=')) return false;
  if (!/^[\p{Lu}\d]/u.test(text) || !/\p{L}{3,}/u.test(text) || pageNumber.test(text) || isStructuralLabel(text)) return false;
  // A heading follows a finished sentence, a list, another heading or the start of a page.
  if (previous !== undefined && previous.trim() && !/[.!?:)"”’]$/.test(previous.trim())) return false;
  const numbered = /^(\d+(\.\d+)*[.)]?|chapter|unit|section|topic|part)\s/i.test(text);
  const significant = words.filter(word => !minor.has(word.toLowerCase()));
  const capitalised = significant.filter(word => /^[\p{Lu}\d]/u.test(word)).length;
  return numbered || text === text.toUpperCase() || capitalised / Math.max(1, significant.length) >= 0.6;
}

// Rebuilds each page's text from overlapping chunks using their stored offsets.
export function pageTexts(chunks: OutlineChunk[]) {
  const pages = new Map<number | null, string>();
  for (const chunk of [...chunks].sort((a, b) => (a.page_number ?? 0) - (b.page_number ?? 0) || a.start_offset - b.start_offset)) {
    const current = pages.get(chunk.page_number) ?? '';
    pages.set(chunk.page_number, current.slice(0, chunk.start_offset).padEnd(chunk.start_offset, ' ') + chunk.content);
  }
  return pages;
}

const position = (page: number | null, offset: number) => (page ?? 0) * 10_000_000 + offset;

export function documentOutline(chunks: OutlineChunk[]): DocumentOutline {
  const pages = [...pageTexts(chunks)].sort(([a], [b]) => (a ?? 0) - (b ?? 0));
  // Repeated short lines on most pages are headers or footers, not content.
  const counts = new Map<string, number>();
  for (const [, text] of pages) {
    for (const line of new Set(text.split('\n').map(normal).filter(line => line && line.length <= 70))) counts.set(line, (counts.get(line) ?? 0) + 1);
  }
  const furniture = pages.length >= 3 ? [...counts].filter(([line, count]) => count >= Math.ceil(pages.length / 2) && !structural.has(line)).map(([line]) => line) : [];
  const ignored = (line: string) => !line.trim() || pageNumber.test(line.trim()) || furniture.includes(normal(line));
  const headings: { title: string; page: number | null; offset: number; atTop: boolean }[] = [];
  for (const [page, text] of pages) {
    let offset = 0;
    let previous: string | undefined;
    let first = true;
    for (const line of text.split('\n')) {
      if (!ignored(line)) {
        if (isHeading(line, previous)) headings.push({ title: line.trim(), page, offset, atTop: first });
        previous = line;
        first = false;
      }
      offset += line.length + 1;
    }
  }
  const lastPage = pages.at(-1)?.[0] ?? null;
  const sections = headings.map((heading, index) => {
    const next = headings[index + 1];
    const endPage = !next ? lastPage : next.atTop && next.page !== null ? Math.max(heading.page ?? 0, next.page - 1) : next.page;
    return {
      title: heading.title, startPage: heading.page, endPage,
      start: position(heading.page, heading.offset), end: next ? position(next.page, next.offset) : Number.MAX_SAFE_INTEGER,
    };
  });
  return { sections, furniture };
}

// Sections a chunk overlaps, so each passage tells the model which part of the document it belongs to.
export function chunkSections(outline: DocumentOutline, chunk: OutlineChunk) {
  const start = position(chunk.page_number, chunk.start_offset);
  const end = position(chunk.page_number, chunk.end_offset);
  return outline.sections.filter(section => section.start < end && section.end > start).map(section => section.title);
}

export type SectionStatus = 'included' | 'partial' | 'later' | 'continues' | 'not_selected';
export function sectionStatus(section: OutlineSection, pages?: { from: number; to: number }): SectionStatus {
  if (!pages || section.startPage === null || section.endPage === null) return 'included';
  if (section.startPage >= pages.from && section.endPage <= pages.to) return 'included';
  // A section that only starts on the last page is analysed in full with the next part.
  if (section.startPage === pages.to && pages.to > pages.from) return 'later';
  if (section.startPage >= pages.from && section.startPage <= pages.to) return 'partial';
  if (section.startPage < pages.from && section.endPage >= pages.from) return 'continues';
  return 'not_selected';
}

export type AnalysisPart = PagePart & { sections: string[] };

// Groups whole sections into page ranges that fit one analysis, so no part starts with a cut-off section.
// A page shared by two sections appears in both parts; the later part treats that text as a continuation.
export function analysisParts(chunks: OutlineChunk[]): AnalysisPart[] {
  const { sections } = documentOutline(chunks);
  if (sections.length < 2 || chunks.some(chunk => chunk.page_number === null)) return pageParts(chunks).map(part => ({ ...part, sections: [] }));
  const totals = (from: number, to: number) => chunks.filter(chunk => chunk.page_number! >= from && chunk.page_number! <= to)
    .reduce((sum, chunk) => ({ characters: sum.characters + chunk.content.length, count: sum.count + 1 }), { characters: 0, count: 0 });
  const fits = (total: { characters: number; count: number }) => total.characters <= analysisLimits.sourceCharacters && total.count <= analysisLimits.chunks;
  const firstPage = Math.min(...chunks.map(chunk => chunk.page_number!));
  const parts: AnalysisPart[] = [];
  let group: OutlineSection[] = [];
  const close = () => {
    if (!group.length) return;
    const from = parts.length ? group[0].startPage! : firstPage;
    const to = group.at(-1)!.endPage!;
    const total = totals(from, to);
    if (fits(total)) parts.push({ from, to, characters: total.characters, fits: true, sections: group.map(section => section.title) });
    else for (const part of pageParts(chunks.filter(chunk => chunk.page_number! >= from && chunk.page_number! <= to))) parts.push({ ...part, sections: [] });
    group = [];
  };
  for (const section of sections) {
    const from = group.length ? (parts.length ? group[0].startPage! : firstPage) : section.startPage!;
    if (group.length && !fits(totals(from, section.endPage!))) close();
    group.push(section);
  }
  close();
  return parts;
}
