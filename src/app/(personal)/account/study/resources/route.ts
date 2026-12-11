import { completionReward } from '@/lib/gamification/server';
import { z } from 'zod';
import { permitsMaterialMutation } from '@/lib/materials/mutation-origin';
import { createServerSupabase } from '@/lib/supabase/server';
import { MaterialsError, requireMaterialSubject } from '@/lib/materials/data';
import { cardEditSchema, generateSchema, notesEditSchema, reviewSchema } from '@/lib/learning-resources/model';
import {
  applyDraft, archiveCard, completeSession, discardDraft, generateResource, readTopicResources, recordReview, ResourceError,
  saveCard, saveNotes, startSession, type ResourceContext,
} from '@/lib/learning-resources/server';

export const runtime = 'nodejs';
export const maxDuration = 60;
const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
const id = z.uuid();
const runInput = z.strictObject({ run: z.uuid() });
const resourceInput = z.strictObject({ resource: z.uuid() });
const cardInput = z.strictObject({ card: z.uuid() });
const sessionInput = z.strictObject({ session: z.uuid() });

async function readInput(request: Request) {
  const text = await request.text();
  if (text.length > 80_000) throw new ResourceError(413, 'This change is too large to save.');
  try { return JSON.parse(text) as unknown; } catch { throw new ResourceError(400, 'Choose valid options.'); }
}
function parse<T>(schema: z.ZodType<T>, input: unknown) {
  const result = schema.safeParse(input);
  if (!result.success) throw new ResourceError(400, 'Check the details and try again.');
  return result.data;
}

async function handler(request: Request) {
  try {
    const url = new URL(request.url);
    if (request.method === 'POST' && !permitsMaterialMutation(request)) throw new ResourceError(403, 'Open your subject in Studyspace and try again.');
    const subject = id.safeParse(url.searchParams.get('subject'));
    if (!subject.success) throw new ResourceError(400, 'Choose a valid subject.');
    const client = await createServerSupabase();
    if (!client) throw new ResourceError(503, 'Personal workspace is unavailable.');
    const { data: { user } } = await client.auth.getUser();
    if (!user) throw new ResourceError(401, 'Sign in to use your learning resources.');
    const context: ResourceContext = { client, owner: user.id, subject: subject.data };
    await requireMaterialSubject(context);
    if (request.method === 'GET') {
      const topic = id.safeParse(url.searchParams.get('topic'));
      if (!topic.success) throw new ResourceError(400, 'Choose a valid topic.');
      return Response.json(await readTopicResources(context, topic.data), { headers });
    }
    const input = await readInput(request);
    const action = url.searchParams.get('action');
    let result: unknown;
    if (action === 'generate') { const data = parse(generateSchema, input); result = await generateResource(context, data.topic, data.kind, data.regenerate); }
    else if (action === 'apply') result = { resource: await applyDraft(context, parse(runInput, input).run) };
    else if (action === 'discard') result = { ok: await discardDraft(context, parse(runInput, input).run) };
    else if (action === 'save-notes') { const data = parse(notesEditSchema, input); result = { version: await saveNotes(context, data.resource, data.baseVersion, data.body) }; }
    else if (action === 'save-card') { const data = parse(cardEditSchema, input); result = { card: await saveCard(context, data.resource, data.card, data.front, data.back) }; }
    else if (action === 'delete-card') result = { ok: await archiveCard(context, parse(cardInput, input).card) };
    else if (action === 'start') result = { session: await startSession(context, parse(resourceInput, input).resource) };
    else if (action === 'review') { const data = parse(reviewSchema, input); result = { ok: await recordReview(context, data.session, data.card, data.rating, data.request) }; }
    else if (action === 'complete') {
      const { session } = parse(sessionInput, input);
      const completed = await completeSession(context, session);
      result = { completed, reward: completed ? await completionReward(client, user.id, session) : null };
    }
    else throw new ResourceError(400, 'Choose a resource action.');
    return Response.json(result, { headers });
  } catch (error) {
    if (error instanceof ResourceError) return Response.json({ error: error.message, ...error.details }, { status: error.status, headers });
    if (error instanceof MaterialsError) return Response.json({ error: error.message }, { status: error.status, headers });
    return Response.json({ error: 'Learning resources are temporarily unavailable.' }, { status: 503, headers });
  }
}

export const GET = handler;
export const POST = handler;
