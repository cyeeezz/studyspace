import { Worker } from 'node:worker_threads';
import { join } from 'node:path';
import { fileLimit, pageLimit, textLimit, type MaterialError } from './types';

export class MaterialProcessingError extends Error {
  constructor(readonly code: MaterialError) {
    super(code);
  }
}

const pdfHeader = '%PDF-';
const decoder = new TextDecoder('utf-8', { fatal: true });

export function normaliseText(text: string) {
  return text.replace(/\r\n?/g, '\n').replace(/[\t ]+\n/g, '\n').replace(/\n{4,}/g, '\n\n\n').trim();
}

export function decodeMaterialText(bytes: Uint8Array) {
  let text: string;
  try {
    text = decoder.decode(bytes);
  } catch {
    throw new MaterialProcessingError('unreadable');
  }
  if (Array.from(text).some(char => {
    const code = char.charCodeAt(0);
    return (code < 32 && code !== 9 && code !== 10 && code !== 13) || code === 127;
  })) throw new MaterialProcessingError('unreadable');
  text = normaliseText(text);
  if (text.length > textLimit) throw new MaterialProcessingError('limit');
  if (!text) throw new MaterialProcessingError('unreadable');
  return text;
}

export function validateFile(bytes: Uint8Array, name: string, declared: string) {
  if (!bytes.length || bytes.length > fileLimit) throw new MaterialProcessingError('limit');
  const header = new TextDecoder().decode(bytes.subarray(0, 5));
  if (/\.pdf$/i.test(name) && header === pdfHeader && (!declared || declared === 'application/pdf' || declared === 'application/octet-stream')) {
    return 'application/pdf';
  }
  if (/\.txt$/i.test(name) && header !== pdfHeader && (!declared || declared === 'text/plain' || declared === 'application/octet-stream')) {
    decodeMaterialText(bytes);
    return 'text/plain';
  }
  throw new MaterialProcessingError('unreadable');
}

let running = 0;

async function extractPdf(bytes: Uint8Array): Promise<string[]> {
  if (!new TextDecoder().decode(bytes.subarray(-2048)).includes('%%EOF')) throw new MaterialProcessingError('unreadable');
  if (running >= 2) throw new MaterialProcessingError('timeout');
  running++;
  try {
    // Load the traced Node worker as a source file so its PDF.js worker and font paths remain relative to the package.
    const options = {
      workerData: { bytes, pageLimit, textLimit },
      resourceLimits: { maxOldGenerationSizeMb: 96, maxYoungGenerationSizeMb: 16 },
      stdout: true,
      stderr: true,
    };
    const worker: Worker = Reflect.construct(Worker, [join(process.cwd(), 'scripts/material-pdf-worker.mjs'), options]);
    worker.stdout?.resume();
    worker.stderr?.resume();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await new Promise<string[]>((resolve, reject) => {
        timer = setTimeout(() => reject(new MaterialProcessingError('timeout')), 15_000);
        worker.once('error', () => reject(new MaterialProcessingError('unreadable')));
        worker.once('exit', () => reject(new MaterialProcessingError('unreadable')));
        worker.once('message', (result: { pages?: string[]; error?: MaterialError }) => {
          if (result.pages) resolve(result.pages);
          else reject(new MaterialProcessingError(result.error ?? 'unreadable'));
        });
      });
    } finally {
      clearTimeout(timer);
      await worker.terminate();
    }
  } finally {
    running--;
  }
}

export function chunkSources(sources: string[], paged: boolean) {
  const chunks: { page_number: number | null; start_offset: number; end_offset: number; content: string }[] = [];
  sources.forEach((text, index) => {
    let start = 0;
    while (start < text.length) {
      const maxEnd = Math.min(start + 1600, text.length);
      const candidates = [text.lastIndexOf('\n\n', maxEnd - 2), text.lastIndexOf('\n', maxEnd - 1), text.lastIndexOf(' ', maxEnd - 1)];
      let end = maxEnd === text.length ? maxEnd : (candidates.find(candidate => candidate >= start + 1000) ?? maxEnd - 1) + 1;
      if (/[\ud800-\udbff]/.test(text[end - 1] ?? '') && end < text.length) end--;
      chunks.push({ page_number: paged ? index + 1 : null, start_offset: start, end_offset: end, content: text.slice(start, end) });
      if (end === text.length) break;
      start = end - 160;
      if (/[\udc00-\udfff]/.test(text[start] ?? '')) start--;
      const boundary = text.slice(start, start + 64).search(/\s/);
      if (boundary !== -1) start += boundary + 1;
    }
  });
  return chunks;
}

export async function prepareMaterial(bytes: Uint8Array, pdf: boolean) {
  const sources = pdf ? (await extractPdf(bytes)).map(normaliseText) : [decodeMaterialText(bytes)];
  const characters = sources.reduce((total, text) => total + text.length, 0);
  if (characters > textLimit) throw new MaterialProcessingError('limit');
  if (pdf && sources.join('').replace(/[^\p{L}\p{N}]/gu, '').length < 20) throw new MaterialProcessingError('insufficient');
  const chunks = chunkSources(sources, pdf);
  return { characters, pages: pdf ? sources.length : null, chunks };
}
