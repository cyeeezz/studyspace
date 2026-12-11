import 'server-only';

import { createHash, randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { decodeMaterialText, MaterialProcessingError, prepareMaterial, validateFile } from './processing';
import { fileLimit, type Material, type MaterialError, type SourceChunk } from './types';

const bucket = 'study-materials';
export const materialFields = 'id,title,source_type,media_type,byte_size,status,page_count,character_count,error_code,lease_until';
const chunkFields = 'id,ordinal,page_number,start_offset,end_offset,content';

export type MaterialContext = { client: SupabaseClient; owner: string; subject: string };
type StoredMaterial = Material & {
  checksum: string;
  storage_path: string | null;
  original_name: string | null;
  pasted_text: string | null;
};

export class MaterialsError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

const unavailable = () => new MaterialsError(503, 'Materials are temporarily unavailable. Try again shortly.');
const missing = () => new MaterialsError(404, 'That material is unavailable.');
const checksum = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

function scope({ client, owner, subject }: MaterialContext) {
  return client.from('documents').select(materialFields).eq('owner_id', owner).eq('subject_id', subject);
}

export async function requireMaterialSubject({ client, owner, subject }: MaterialContext) {
  const result = await client.from('subjects').select('id').eq('owner_id', owner).eq('id', subject).is('archived_at', null).maybeSingle();
  if (result.error) throw unavailable();
  if (!result.data) throw new MaterialsError(404, 'That subject is unavailable.');
}

export async function listMaterials(context: MaterialContext) {
  const result = await scope(context).order('created_at', { ascending: false }).returns<Material[]>();
  if (result.error) throw unavailable();
  return result.data;
}

async function readMaterial({ client, owner, subject }: MaterialContext, id: string) {
  const result = await client.from('documents').select(`${materialFields},storage_path,original_name,checksum,pasted_text`)
    .eq('owner_id', owner).eq('subject_id', subject).eq('id', id).maybeSingle<StoredMaterial>();
  if (result.error) throw unavailable();
  if (!result.data) throw missing();
  const row = result.data;
  if (row.storage_path !== (row.source_type === 'file' ? `${owner}/${id}/original` : null)) throw unavailable();
  return row;
}

function updateMaterial({ client, owner, subject }: MaterialContext, id: string, values: Record<string, string | null>) {
  return client.from('documents').update({ ...values, updated_at: new Date().toISOString() })
    .eq('owner_id', owner).eq('subject_id', subject).eq('id', id);
}

async function storedBytes(context: MaterialContext, row: StoredMaterial) {
  if (!row.storage_path) return new TextEncoder().encode(row.pasted_text ?? '');
  const result = await context.client.storage.from(bucket).download(row.storage_path);
  if (result.error || !result.data || result.data.size > fileLimit || result.data.size !== row.byte_size) {
    throw new MaterialProcessingError('storage');
  }
  const bytes = new Uint8Array(await result.data.arrayBuffer());
  if (checksum(bytes) !== row.checksum) throw new MaterialProcessingError('storage');
  return bytes;
}

export async function processMaterial(context: MaterialContext, id: string) {
  const row = await readMaterial(context, id);
  if (row.status === 'ready' || row.status === 'deleting') return;
  const lease = randomUUID();
  const result = await context.client.rpc('claim_material_processing', {
    document: id, subject: context.subject, lease,
  });
  if (result.error) throw unavailable();
  if (result.data !== true) return;
  let code: MaterialError;
  try {
    const bytes = await storedBytes(context, row);
    if (row.original_name && validateFile(bytes, row.original_name, row.media_type) !== row.media_type) {
      throw new MaterialProcessingError('unreadable');
    }
    const result = await prepareMaterial(bytes, row.media_type === 'application/pdf');
    const publish = await context.client.rpc('publish_material_chunks', {
      document: id, lease, pages: result.pages, characters: result.characters, chunks: result.chunks,
    });
    if (!publish.error && publish.data === true) return;
    code = 'persistence';
  } catch (error) {
    code = error instanceof MaterialProcessingError ? error.code : 'persistence';
  }
  const cleared = await updateMaterial(context, id, {
    status: ['insufficient', 'encrypted', 'limit'].includes(code) ? 'unsupported' : 'failed',
    lease_id: null, lease_until: null, error_code: code,
  }).eq('lease_id', lease);
  if (cleared.error) throw unavailable();
}

export async function addMaterial(context: MaterialContext, source: {
  title: string; bytes: Uint8Array; originalName?: string; media: Material['media_type'];
}) {
  const pasted = source.originalName ? null : decodeMaterialText(source.bytes);
  // Canonical pasted content is used for both the checksum and extraction.
  const bytes = pasted === null ? source.bytes : new TextEncoder().encode(pasted);
  const hash = checksum(bytes);
  const result = await context.client.from('documents').insert({
    subject_id: context.subject, title: source.title, original_name: source.originalName ?? null,
    source_type: source.originalName ? 'file' : 'paste', media_type: source.media,
    byte_size: bytes.length, checksum: hash, pasted_text: pasted,
  }).select('id').single<{ id: string }>();
  if (result.error && !['23505','23514'].includes(result.error.code)) throw unavailable();
  const duplicate = result.error ? await scope(context).eq('checksum', hash).maybeSingle<Material>() : null;
  if (duplicate?.error) throw unavailable();
  const id = result.data?.id ?? duplicate?.data?.id;
  if (!id) throw new MaterialsError(409, 'This subject has reached its material limit. Remove a material before adding another.');
  let row = await readMaterial(context, id);
  if (row.status === 'deleting') throw new MaterialsError(409, 'This material is being removed. Finish removal before adding it again.');
  if (row.storage_path && source.originalName) {
    if (row.status === 'failed' && row.error_code === 'storage') {
      const reset = await updateMaterial(context, id, { status: 'awaiting_upload', error_code: null })
        .eq('status', 'failed').eq('error_code', 'storage');
      if (reset.error) throw unavailable();
      row = await readMaterial(context, id);
    }
    if (row.status === 'awaiting_upload' && row.storage_path) {
      const file = new Blob([new Uint8Array(bytes)], { type: row.media_type });
      // Concurrent submissions target the same registered path. An existing object is safe only
      // after processMaterial has verified its size and checksum.
      const uploaded = await context.client.storage.from(bucket).upload(row.storage_path, file, { upsert: false, contentType: row.media_type });
      if (uploaded.error) {
        try {
          await storedBytes(context, row);
        } catch {
          await updateMaterial(context, id, { error_code: 'storage' }).eq('status', 'awaiting_upload');
          throw new MaterialsError(503, 'The upload did not finish. Select the same file to resume it.');
        }
      }
    }
  }
  await processMaterial(context, id);
  return { duplicate: !result.data };
}

export async function renameMaterial(context: MaterialContext, id: string, title: string) {
  const result = await updateMaterial(context, id, { title }).neq('status', 'deleting').select('id').maybeSingle();
  if (result.error) throw unavailable();
  if (!result.data) throw missing();
}

export async function removeMaterial(context: MaterialContext, id: string) {
  const row = await readMaterial(context, id);
  const marked = await updateMaterial(context, id, {
    status: 'deleting', lease_id: null, lease_until: null, error_code: null,
  }).select('id').maybeSingle();
  if (marked.error) throw unavailable();
  if (!marked.data) throw missing();
  if (row.storage_path) {
    const removed = await context.client.storage.from(bucket).remove([row.storage_path]);
    if (removed.error) throw unavailable();
  }
  const purged = await context.client.rpc('remove_material_record', { document: id });
  if (purged.error || !purged.data) throw unavailable();
}

export async function downloadMaterial(context: MaterialContext, id: string) {
  const row = await readMaterial(context, id);
  if (!row.storage_path || row.status === 'deleting') throw missing();
  return { bytes: await storedBytes(context, row), name: row.original_name ?? 'material' };
}

export async function readReadyMaterialChunks(context: MaterialContext, ids: string[]) {
  await requireMaterialSubject(context);
  const unique = [...new Set(ids)];
  if (!unique.length || unique.length > 5) throw new MaterialsError(400, 'Select between one and five documents.');
  const docs = await scope(context).in('id', unique).eq('status', 'ready').returns<Material[]>();
  if (docs.error) throw unavailable();
  if (docs.data.length !== unique.length) throw missing();
  const documents = await Promise.all(docs.data.map(async document => {
    const result = await context.client.from('document_chunks').select(chunkFields)
      .eq('owner_id', context.owner).eq('subject_id', context.subject).eq('document_id', document.id)
      .order('ordinal').limit(500).returns<SourceChunk[]>();
    if (result.error || !result.data.length) throw unavailable();
    return { document, chunks: result.data };
  }));
  return documents;
}
