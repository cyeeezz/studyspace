import { completionReward } from '@/lib/gamification/server';
import { z } from 'zod';
import { permitsMaterialMutation } from '@/lib/materials/mutation-origin';
import { createServerSupabase } from '@/lib/supabase/server';
import { MaterialsError, requireMaterialSubject } from '@/lib/materials/data';
import { generateAssessmentSchema, responsesSchema } from '@/lib/assessments/model';
import {
  AssessmentError, archiveAssessment, checkQuestion, generateAssessment, listAssessments, markWrittenAnswers, readAttempt, saveResponses, startAttempt, submitAttempt,
  type AssessmentContext,
} from '@/lib/assessments/server';

export const runtime = 'nodejs';
export const maxDuration = 120;
const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
const id = z.uuid();
const assessmentInput = z.strictObject({ assessment: z.uuid() });
const attemptInput = z.strictObject({ attempt: z.uuid() });
const saveInput = z.strictObject({ attempt: z.uuid(), responses: responsesSchema });
const checkInput = z.strictObject({ attempt: z.uuid(), question: z.uuid(), responses: responsesSchema });

async function readInput(request: Request) {
  const text = await request.text();
  if (text.length > 120_000) throw new AssessmentError(413, 'These answers are too long to save.');
  try { return JSON.parse(text) as unknown; } catch { throw new AssessmentError(400, 'Choose valid options.'); }
}
function parse<T>(schema: z.ZodType<T>, input: unknown) {
  const result = schema.safeParse(input);
  if (!result.success) throw new AssessmentError(400, 'Check the details and try again.');
  return result.data;
}

// Reading, starting, resuming and retaking never call the AI service; only action=generate and action=mark do, on request.
async function handler(request: Request) {
  try {
    const url = new URL(request.url);
    if (request.method === 'POST' && !permitsMaterialMutation(request)) throw new AssessmentError(403, 'Open your subject in Studyspace and try again.');
    const subject = id.safeParse(url.searchParams.get('subject'));
    if (!subject.success) throw new AssessmentError(400, 'Choose a valid subject.');
    const client = await createServerSupabase();
    if (!client) throw new AssessmentError(503, 'Personal workspace is unavailable.');
    const { data: { user } } = await client.auth.getUser();
    if (!user) throw new AssessmentError(401, 'Sign in to use your assessments.');
    const context: AssessmentContext = { client, owner: user.id, subject: subject.data };
    await requireMaterialSubject(context);
    if (request.method === 'GET') {
      const attempt = url.searchParams.get('attempt');
      if (attempt !== null) return Response.json(await readAttempt(context, parse(id, attempt)), { headers });
      const topic = url.searchParams.get('topic');
      const kind = url.searchParams.get('kind');
      return Response.json(await listAssessments(context, {
        topic: topic === null ? undefined : parse(id, topic), kind: kind === 'quiz' || kind === 'diagnostic' ? kind : undefined,
      }), { headers });
    }
    const input = await readInput(request);
    const action = url.searchParams.get('action');
    let result: unknown;
    if (action === 'generate') result = await generateAssessment(context, parse(generateAssessmentSchema, input));
    else if (action === 'start') result = { attempt: await startAttempt(context, parse(assessmentInput, input).assessment) };
    else if (action === 'save') { const data = parse(saveInput, input); result = { ok: await saveResponses(context, data.attempt, data.responses) }; }
    else if (action === 'check') { const data = parse(checkInput, input); result = { ok: await checkQuestion(context, data.attempt, data.question, data.responses[data.question] ?? {}) }; }
    else if (action === 'submit') {
      const data = parse(saveInput, input);
      const summary = await submitAttempt(context, data.attempt, data.responses);
      result = { summary, reward: await completionReward(client, user.id, data.attempt) };
    }
    else if (action === 'mark') result = await markWrittenAnswers(context, parse(attemptInput, input).attempt);
    else if (action === 'archive') result = { ok: await archiveAssessment(context, parse(assessmentInput, input).assessment) };
    else throw new AssessmentError(400, 'Choose an assessment action.');
    return Response.json(result, { headers });
  } catch (error) {
    if (error instanceof AssessmentError) return Response.json({ error: error.message, ...error.details }, { status: error.status, headers });
    if (error instanceof MaterialsError) return Response.json({ error: error.message }, { status: error.status, headers });
    return Response.json({ error: 'Assessments are temporarily unavailable.' }, { status: 503, headers });
  }
}

export const GET = handler;
export const POST = handler;
