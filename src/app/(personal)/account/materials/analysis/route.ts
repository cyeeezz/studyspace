import { z } from 'zod';
import { permitsMaterialMutation } from '@/lib/materials/mutation-origin';
import { createServerSupabase } from '@/lib/supabase/server';
import { MaterialsError, requireMaterialSubject } from '@/lib/materials/data';
import { AnalysisLimitError, analyseMaterials, confirmAnalysis, listAnalyses, readAllowance, readAnalysis } from '@/lib/analysis/server';
import { analysisRequestSchema, confirmationSchema } from '@/lib/analysis/model';

export const runtime = 'nodejs';
export const maxDuration = 60;
const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };

async function readInput(request: Request) {
  if (!request.body) throw new MaterialsError(400, 'Choose valid analysis options.');
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const item = await reader.read();
      if (item.done) break;
      size += item.value.length;
      if (size > 32_000) {
        void reader.cancel().catch(() => {});
        throw new MaterialsError(413, 'The review is too large.');
      }
      chunks.push(item.value);
    }
    try { return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown; }
    catch { throw new MaterialsError(400, 'Choose valid analysis options.'); }
  } finally {
    reader.releaseLock();
  }
}

async function handler(request: Request) {
  try {
    const url = new URL(request.url);
    if (request.method === 'POST' && !permitsMaterialMutation(request)) {
      throw new MaterialsError(403, 'Open your subject in Studyspace and try again.');
    }
    const subject = z.uuid().safeParse(url.searchParams.get('subject'));
    if (!subject.success) throw new MaterialsError(400, 'Choose a valid subject.');
    const client = await createServerSupabase();
    if (!client) throw new MaterialsError(503, 'Personal workspace is unavailable.');
    const { data: { user } } = await client.auth.getUser();
    if (!user) throw new MaterialsError(401, 'Sign in to analyse private materials.');
    const context = { client, owner: user.id, subject: subject.data };
    await requireMaterialSubject(context);
    if (request.method === 'GET') {
      const run = url.searchParams.get('run');
      if (run && !z.uuid().safeParse(run).success) throw new MaterialsError(400, 'Choose a valid review.');
      if (run) return Response.json(await readAnalysis(context, run), { headers });
      const [runs, allowance] = await Promise.all([listAnalyses(context), readAllowance(context)]);
      return Response.json({ runs, allowance }, { headers });
    }
    const input = await readInput(request);
    if (url.searchParams.get('action') === 'confirm') {
      const parsed = confirmationSchema.safeParse(input);
      if (!parsed.success) throw new MaterialsError(400, 'Review the selected topics and relationships.');
      await confirmAnalysis(context, parsed.data);
      return Response.json({ ok: true }, { headers });
    }
    if (url.searchParams.get('action') !== 'analyse') throw new MaterialsError(400, 'Choose an analysis action.');
    const parsed = analysisRequestSchema.safeParse(input);
    if (!parsed.success || new Set(parsed.data.documents).size !== parsed.data.documents.length) {
      throw new MaterialsError(400, 'Choose one to three distinct ready materials.');
    }
    return Response.json(await analyseMaterials(context, parsed.data.documents, parsed.data.repeat, parsed.data.pages), { headers });
  } catch (error) {
    if (error instanceof AnalysisLimitError) {
      return Response.json({ error: error.message, limit: error.reason, availableAt: error.availableAt }, { status: error.status, headers });
    }
    if (error instanceof MaterialsError) return Response.json({ error: error.message }, { status: error.status, headers });
    return Response.json({ error: 'Topic analysis is temporarily unavailable.' }, { status: 503, headers });
  }
}

export const GET = handler;
export const POST = handler;
