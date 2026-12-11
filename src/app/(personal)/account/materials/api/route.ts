import { z } from 'zod';
import { permitsMaterialMutation } from '@/lib/materials/mutation-origin';
import { createServerSupabase } from '@/lib/supabase/server';
import {
  addMaterial, downloadMaterial, listMaterials, MaterialsError, processMaterial, readReadyMaterialChunks,
  removeMaterial, renameMaterial, requireMaterialSubject,
} from '@/lib/materials/data';
import { decodeMaterialText, MaterialProcessingError, validateFile } from '@/lib/materials/processing';
import { fileLimit, materialErrors, pasteLimit } from '@/lib/materials/types';

export const runtime = 'nodejs';
export const maxDuration = 60;

const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
const uuid = z.uuid();
const titleSchema = z.string().trim().min(1).max(120).regex(/^[^\p{Cc}]+$/u);

function fail(status: number, message: string): never {
  throw new MaterialsError(status, message);
}

async function body(request: Request, limit: number) {
  const sizeHeader = request.headers.get('content-length');
  if (sizeHeader !== null && (!/^\d+$/.test(sizeHeader) || Number(sizeHeader) > limit)) {
    fail(413, 'This upload exceeds the size limit.');
  }
  if (!request.body) fail(400, 'Choose a file or enter some text.');
  const reader = request.body.getReader();
  let expired = false;
  const deadline = setTimeout(() => { expired = true; void reader.cancel().catch(() => {}); }, 15_000);
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const result = await reader.read();
      if (result.done) break;
      total += result.value.length;
      if (total > limit) {
        void reader.cancel().catch(() => {});
        fail(413, 'This upload exceeds the size limit.');
      }
      chunks.push(result.value);
    }
  } finally {
    clearTimeout(deadline);
    reader.releaseLock();
  }
  if (expired) fail(408, 'The upload took too long. Try again.');
  if (!total || (sizeHeader !== null && total !== Number(sizeHeader))) fail(400, 'The upload did not finish. Try again.');
  return Buffer.concat(chunks, total);
}

function displayHeader(request: Request, key: string) {
  try {
    return decodeURIComponent(request.headers.get(key) ?? '');
  } catch {
    return fail(400, 'The material name is invalid.');
  }
}

async function handle(request: Request) {
  try {
    const url = new URL(request.url);
    if (request.method === 'POST' && !permitsMaterialMutation(request)) {
      fail(403, 'Open Materials in Studyspace and try again.');
    }
    const subject = uuid.safeParse(url.searchParams.get('subject'));
    if (!subject.success) fail(400, 'Choose a valid subject.');
    const client = await createServerSupabase();
    if (!client) fail(503, 'Personal materials are currently unavailable.');
    const { data: { user } } = await client.auth.getUser();
    if (!user) fail(401, 'Sign in to manage private materials.');
    const context = { client, owner: user.id, subject: subject.data };
    await requireMaterialSubject(context);
    const action = url.searchParams.get('action');
    if (request.method === 'GET' && !action) return Response.json({ documents: await listMaterials(context) }, { headers });

    if (request.method === 'POST' && (action === 'upload' || action === 'paste')) {
      const isFile = action === 'upload';
      const originalName = isFile ? displayHeader(request, 'x-material-name').normalize('NFC').trim() : undefined;
      if (originalName !== undefined && (!originalName || originalName.length > 180 || /[\\/\p{Cc}\p{Cf}]/u.test(originalName))) {
        fail(400, 'Choose a file with a shorter, valid filename.');
      }
      const title = titleSchema.safeParse(isFile ? originalName?.slice(0, 120) : displayHeader(request, 'x-material-title'));
      if (!title.success) fail(400, 'Enter a title between 1 and 120 characters.');
      const bytes = await body(request, isFile ? fileLimit : pasteLimit);
      let media: 'application/pdf' | 'text/plain' = 'text/plain';
      if (originalName) {
        try {
          media = validateFile(bytes, originalName, (request.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase());
        } catch {
          fail(415, 'Choose a correctly labelled digital PDF or UTF-8 TXT file. Other formats are unsupported.');
        }
      } else {
        decodeMaterialText(bytes);
      }
      const result = await addMaterial(context, { title: title.data, bytes, originalName, media });
      return Response.json(result, { headers });
    }

    const id = uuid.safeParse(url.searchParams.get('id'));
    if (!id.success) fail(400, 'Choose a valid material.');
    if (request.method === 'GET' && action === 'preview') {
      const [result] = await readReadyMaterialChunks(context, [id.data]);
      return Response.json(result, { headers });
    }
    if (request.method === 'GET' && action === 'download') {
      const { bytes, name } = await downloadMaterial(context, id.data);
      return new Response(new Uint8Array(bytes), { headers: {
        ...headers, 'Content-Type': 'application/octet-stream',
        'Content-Disposition': `attachment; filename="material"; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, char => '%' + char.charCodeAt(0).toString(16))}`,
      } });
    }
    if (request.method === 'POST') {
      if (action === 'retry') await processMaterial(context, id.data);
      else if (action === 'delete') await removeMaterial(context, id.data);
      else if (action === 'rename') {
        const title = titleSchema.safeParse(displayHeader(request, 'x-material-title'));
        if (!title.success) fail(400, 'Enter a title between 1 and 120 characters.');
        await renameMaterial(context, id.data, title.data);
      } else fail(400, 'That action is unavailable.');
      return Response.json({ ok: true }, { headers });
    }
    return fail(400, 'That action is unavailable.');
  } catch (error) {
    if (error instanceof MaterialsError) return Response.json({ error: error.message }, { status: error.status, headers });
    if (error instanceof MaterialProcessingError) return Response.json({ error: materialErrors[error.code] }, { status: 422, headers });
    return Response.json({ error: 'Materials are temporarily unavailable.' }, { status: 503, headers });
  }
}

export const GET = handle;
export const POST = handle;
