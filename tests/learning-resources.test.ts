import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { cardsDraft, cardsModelSchema, notesDraft, notesModelSchema } from '../src/lib/learning-resources/model';
import { deckProgress, fromRecall, nextUnrated, toRecall } from '../src/lib/flashcards';
import { NotesBody } from '../src/components/notes-view';
import { FlashcardReview } from '../src/components/flashcard-review';

const chunks = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', '33333333-3333-4333-8333-333333333333'];

describe('notes drafts', () => {
  const empty = { key_points: [], definitions: [], steps: [], formulas: [], examples: [], code: [], comparison: [] };
  const output = notesModelSchema.parse({
    overview: 'Enzymes are biological catalysts with specific active sites.',
    sections: [
      { ...empty, heading: 'Key concepts', sources: ['s2'], explanation: ['Each enzyme has an active site with a specific shape.'],
        definitions: [{ term: 'Active site', meaning: 'The region that binds a complementary substrate.' }], key_points: ['Enzymes are not used up.'] },
      { ...empty, heading: 'Rate and temperature', sources: ['s1', 's2'], explanation: ['Rate rises to an optimum.', 'High temperatures denature enzymes.'],
        formulas: [{ expression: 'rate = 1 / time', meaning: 'Rate is the reciprocal of the time taken.' }], steps: ['Heat the mixture.', 'Time the reaction.'],
        comparison: [['Inhibitor', 'Binds'], ['Competitive', 'Active site'], ['Non-competitive', 'Elsewhere | allosteric', 'extra']], examples: ['Amylase digests starch.'],
        code: ['rate = 1 / t'] },
    ],
    takeaways: ['The active site determines specificity.'],
  });

  it('converts validated output into notes with numbered sources in first-use order', () => {
    const draft = notesDraft('Enzymes', output, chunks);
    expect(draft.citations).toEqual([{ ordinal: 1, chunk_id: chunks[1] }, { ordinal: 2, chunk_id: chunks[0] }]);
    expect(draft.body).toContain('## Key concepts');
    expect(draft.body).toContain('- **Active site**: The region that binds a complementary substrate.');
    expect(draft.body).toContain('Sources: [1]');
    expect(draft.body).toContain('Sources: [2] [1]');
    expect(draft.body).toContain('$$\nrate = 1 / time\n$$');
    expect(draft.body).toContain('1. Heat the mixture.');
    expect(draft.body).toContain('| Non-competitive | Elsewhere / allosteric / extra |');
    expect(draft.body).toContain('> **Example:** Amylase digests starch.');
    expect(draft.body).toContain('```\nrate = 1 / t\n```');
    expect(draft.body.endsWith('- The active site determines specificity.')).toBe(true);
  });

  it('accepts the minimal shape that previously failed: a section with only explanation and empty lists', () => {
    // Regression: the old block format let schema-valid output (for example a definition without its text) fail conversion.
    const minimal = notesModelSchema.parse({ overview: 'Overview.', takeaways: ['One point.'],
      sections: [{ ...empty, heading: 'Transcription', sources: ['s1'], explanation: ['DNA is copied into mRNA in the nucleus.'] }] });
    expect(notesDraft('Gene expression', minimal, chunks).body).toContain('DNA is copied into mRNA in the nucleus.');
    expect(notesModelSchema.safeParse({ overview: 'x', takeaways: ['y'], sections: [{ heading: 'H', sources: ['s1'], explanation: ['t'], definitions: [{ term: 'Only a term' }] }] }).success).toBe(false);
  });

  it('turns inline source labels into numbered markers and rejects unknown inline labels', () => {
    // Regression: the first live notes showed raw labels such as "(s1, s2)" in the text.
    const inline = notesModelSchema.parse({ overview: 'Cells contain organelles (s1).', takeaways: ['Membranes control entry and exit [s3].'],
      sections: [{ ...empty, heading: 'Organelles', sources: ['s2'], explanation: ['The nucleus holds DNA (s1, s2). Ribosomes build proteins (s2 and s3).'],
        definitions: [{ term: 'Nucleoid', meaning: 'Where prokaryotic DNA is kept (s1).' }], key_points: ['Cells with high energy demands have many mitochondria (s2).'],
        comparison: [['Cell', 'Nucleus'], ['Prokaryotic', 'Absent (s1)']] }] });
    const draft = notesDraft('Cell structure', inline, chunks);
    expect(draft.body).not.toMatch(/\bs[0-9]\b/);
    expect(draft.body).toContain('Cells contain organelles [1].');
    expect(draft.body).toContain('The nucleus holds DNA [1] [2]. Ribosomes build proteins [2] [3].');
    expect(draft.body).toContain('- **Nucleoid**: Where prokaryotic DNA is kept [1].');
    expect(draft.body).toContain('| Prokaryotic | Absent [1] |');
    expect(draft.body).toContain('- Membranes control entry and exit [3].');
    expect(draft.body).toContain('Sources: [2]');
    expect(draft.citations).toEqual([{ ordinal: 1, chunk_id: chunks[0] }, { ordinal: 2, chunk_id: chunks[1] }, { ordinal: 3, chunk_id: chunks[2] }]);
    expect(() => notesDraft('x', { ...inline, overview: 'Unsupported claim (s7).' }, chunks)).toThrow('Unknown source reference.');
  });

  it('rejects unknown sources, missing fields, empty explanations and oversized output', () => {
    expect(() => notesDraft('x', { ...output, sections: [{ ...output.sections[0], sources: ['s9'] }] }, chunks)).toThrow('Unknown source reference.');
    expect(notesModelSchema.safeParse({ ...output, sections: [{ ...output.sections[0], explanation: [] }] }).success).toBe(false);
    expect(notesModelSchema.safeParse({ ...output, sections: [{ heading: 'H', sources: ['s1'], explanation: ['t'] }] }).success).toBe(false);
    expect(notesModelSchema.safeParse({ ...output, sections: Array.from({ length: 9 }, () => output.sections[0]) }).success).toBe(false);
    expect(notesModelSchema.safeParse({ ...output, sections: [{ ...output.sections[0], sources: [chunks[0]] }] }).success).toBe(false);
    expect(() => notesDraft('x', { ...output, sections: Array.from({ length: 8 }, () => ({ ...output.sections[1], explanation: Array.from({ length: 4 }, () => 'x'.repeat(900)), code: ['y'.repeat(1200), 'z'.repeat(1200)] })) }, chunks)).not.toThrow();
  });
});

describe('flashcard drafts', () => {
  const card = (front: string, back: string, kind = 'concept', sources = ['s1']) => ({ kind, front, back, sources });
  const valid = [card('What is an enzyme?', 'A biological catalyst.', 'definition'), card('What binds the substrate?', 'The active site.'),
    card('Enzymes are not ____ in reactions.', 'used up', 'cloze', ['s2']), card('A biological catalyst is called what?', 'An enzyme.', 'reverse', ['s1', 's3'])];

  it('keeps valid cards with their own numbered sources', () => {
    const draft = cardsDraft('Enzymes', cardsModelSchema.parse({ cards: valid }), chunks);
    expect(draft.cards).toHaveLength(4);
    expect(draft.cards[3].citations).toEqual([{ ordinal: 1, chunk_id: chunks[0] }, { ordinal: 2, chunk_id: chunks[2] }]);
  });

  it('rejects duplicates, blank-less cloze cards, answers that repeat the question and out-of-range decks', () => {
    expect(() => cardsDraft('x', cardsModelSchema.parse({ cards: [...valid, card('What is an  enzyme', 'Again.')] }), chunks)).toThrow('Duplicate flashcards.');
    expect(() => cardsDraft('x', cardsModelSchema.parse({ cards: [...valid.slice(0, 3), card('Enzymes catalyse reactions.', 'x', 'cloze')] }), chunks)).toThrow('A cloze card has no blank.');
    expect(() => cardsDraft('x', cardsModelSchema.parse({ cards: [...valid.slice(0, 3), card('Same text here', 'same text here')] }), chunks)).toThrow('repeats its question');
    expect(cardsModelSchema.safeParse({ cards: valid.slice(0, 3) }).success).toBe(false);
    expect(cardsModelSchema.safeParse({ cards: Array.from({ length: 17 }, (_, i) => card(`Question ${i}?`, 'A')) }).success).toBe(false);
  });
});

describe('flashcard progression', () => {
  const cards = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  it('moves to the next unrated card, wraps to earlier ones and reports completion', () => {
    expect(nextUnrated(cards, {}, -1)).toBe(0);
    expect(nextUnrated(cards, { a: 'Good' }, 0)).toBe(1);
    expect(nextUnrated(cards, { b: 'Good', c: 'Easy' }, 2)).toBe(0);
    expect(nextUnrated(cards, { a: 1, b: 1, c: 1 }, 0)).toBe(-1);
    expect(deckProgress(cards, { a: 'Good' })).toEqual({ reviewed: 1, total: 3, complete: false, percent: 33 });
    expect(deckProgress(cards, { a: 1, b: 1, c: 1 }).complete).toBe(true);
    expect(toRecall('Again')).toBe('again');
    expect(fromRecall('easy')).toBe('Easy');
  });

  it('renders the shared review surface on the first unrated card', () => {
    const html = renderToStaticMarkup(createElement(FlashcardReview, { cards: [{ id: 'a', front: 'Front A', back: 'Back A' }, { id: 'b', front: 'Front B', back: 'Back B' }], rated: { a: 'Good' }, onRate: () => {} }));
    expect(html).toContain('1/2 reviewed');
    expect(html).toContain('Card 2 of 2');
    expect(html).toContain('Front B');
    expect(html).not.toContain('Back B');
  });
});

describe('notes rendering', () => {
  const sources = [
    { ordinal: 1, title: 'Synthetic notes', location: 'Page 2', removed: false, href: '/account/subjects?subject=s&material=m#materials' },
    { ordinal: 2, title: 'Deleted file', location: 'Page 1', removed: true },
  ];
  it('renders structure and source markers without interpreting HTML', () => {
    const html = renderToStaticMarkup(createElement(NotesBody, { body: '## Heading\nText with <script>alert(1)</script> and **bold** [1] [2] [7]\n\n- one\n- two\n\n$$\nE = mc^2\n$$\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\n```\nprint("hi")\n```\nSources: [1]', sources }));
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('<h3>Heading</h3>');
    expect(html).toContain('<strong>bold</strong>');
    expect(html).toContain('href="#source-1"');
    expect(html).toContain('data-removed="true"');
    expect(html).toContain('[7?]');
    expect(html).toContain('<ul><li>one</li><li>two</li></ul>');
    expect(html).toContain('role="math"');
    expect(html).toContain('<th scope="col">A</th>');
    expect(html).toContain('print(&quot;hi&quot;)');
  });
});
