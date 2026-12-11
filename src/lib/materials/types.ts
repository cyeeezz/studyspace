export const fileLimit = 3 * 1024 * 1024;
export const pasteLimit = 480_000;
export const textLimit = 120_000;
export const pageLimit = 40;
export const batchLimit = 5;
export const subjectDocumentLimit = 30;

export const materialErrors = {
  storage: 'The original file could not be saved or read. Try again, or select the same file to resume the upload.',
  timeout: 'Extraction was interrupted or took too long. Try again.',
  unreadable: 'This document could not be read. For TXT, save the file as UTF-8 and try again.',
  encrypted: 'This PDF is locked. Upload an unlocked copy or paste its text.',
  insufficient: 'There is too little extractable text. This PDF may be scanned or image-based. OCR is unavailable. Try pasting the text.',
  limit: 'This document exceeds the page or extracted-text limit. Try a shorter section.',
  persistence: 'Extracted text could not be saved. Try again.',
} as const;

export type MaterialError = keyof typeof materialErrors;
export type Material = {
  id: string;
  title: string;
  source_type: 'file' | 'paste';
  media_type: 'application/pdf' | 'text/plain';
  byte_size: number;
  status: 'awaiting_upload' | 'processing' | 'ready' | 'failed' | 'unsupported' | 'deleting';
  page_count: number | null;
  character_count: number | null;
  error_code: MaterialError | null;
  lease_until: string | null;
};

export type SourceChunk = {
  id: string;
  ordinal: number;
  page_number: number | null;
  start_offset: number;
  end_offset: number;
  content: string;
};
