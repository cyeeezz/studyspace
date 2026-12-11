import { describe, expect, it } from 'vitest';
import { chunkSources, decodeMaterialText, prepareMaterial, validateFile } from '../src/lib/materials/processing';
import { fileLimit } from '../src/lib/materials/types';
import { samplePdf } from './fixtures/material-pdf';

const text = (value: string) => new TextEncoder().encode(value);

describe('private material preparation', () => {
  it('checks bytes, declared media type, extension, encoding and size', () => {
    expect(validateFile(text('Heading\n\nλ = 2'), 'notes.txt', 'text/plain')).toBe('text/plain');
    expect(validateFile(samplePdf(['Digital notes about the water cycle.']), 'notes.pdf', 'application/pdf')).toBe('application/pdf');
    expect(() => validateFile(text('bogus PDF'), 'notes.pdf', 'application/pdf')).toThrow();
    expect(() => validateFile(text('hello'), 'notes.docx', 'text/plain')).toThrow();
    expect(() => validateFile(text('hello'), 'notes.txt', 'image/png')).toThrow();
    expect(() => validateFile(new Uint8Array(fileLimit + 1), 'notes.txt', 'text/plain')).toThrow();
    expect(() => decodeMaterialText(Uint8Array.of(255, 254, 1))).toThrow();
    expect(() => decodeMaterialText(text('hello\u0000world'))).toThrow();
    expect(() => decodeMaterialText(text('  \n  '))).toThrow();
  });

  it('preserves UTF-8 notation, headings and paragraph breaks', async () => {
    const result = await prepareMaterial(text('Heading\r\n\r\nλ = 2\r\n'), false);
    expect(result.pages).toBeNull();
    expect(result.chunks).toEqual([{ page_number: null, start_offset: 0, end_offset: 14, content: 'Heading\n\nλ = 2' }]);
  });

  it('parses PDF text and retains true page numbers across a blank page', async () => {
    const result = await prepareMaterial(samplePdf(['Water evaporates from the surface of a liquid.', null, 'Condensation forms liquid water from water vapour.']), true);
    expect(result.pages).toBe(3);
    expect(result.chunks.map(chunk => chunk.page_number)).toEqual([1, 3]);
    expect(result.chunks[1].content).toContain('Condensation');
  }, 20_000);

  it('rejects PDFs with no extractable text, damaged PDFs and excess pages', async () => {
    await expect(prepareMaterial(samplePdf([null]), true)).rejects.toMatchObject({ code: 'insufficient' });
    await expect(prepareMaterial(text('%PDF-1.7\nnot a PDF\n%%EOF'), true)).rejects.toMatchObject({ code: 'unreadable' });
    await expect(prepareMaterial(samplePdf(Array(41).fill(null)), true)).rejects.toMatchObject({ code: 'limit' });
  }, 20_000);

  it('produces deterministic bounded chunks with overlapping exact offsets', () => {
    const source = ('A heading\n\nPhysical processes move water through the atmosphere.\n').repeat(80) + 'Δ';
    const parts = chunkSources([source], false);
    expect(parts).toEqual(chunkSources([source], false));
    expect(parts.length).toBeGreaterThan(2);
    parts.forEach((part, index) => {
      expect(part.content).toBe(source.slice(part.start_offset, part.end_offset));
      expect(part.content.length).toBeLessThanOrEqual(1600);
      if (index) expect(part.start_offset).toBeLessThan(parts[index - 1].end_offset);
    });
    expect(parts.at(-1)?.end_offset).toBe(source.length);
  });
});
