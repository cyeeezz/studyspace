'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { setupHref, setupStage } from '@/lib/study-routine';
import { requireAccount } from '@/lib/account-identity';
import { relationshipChangesError, type RelationshipChanges } from '@/lib/graph';
import {
  readRoutine, edgeInput, relationshipChangesInput, examInput, positionInput, profileInput, subjectInput, topicInput, uuid,
} from '@/lib/personal-workspace';

type Operation = 'profile' | 'routine' | 'subject' | 'archive' | 'exam' | 'remove-exam'
  | 'topic' | 'remove-topic' | 'relationship' | 'remove-relationship' | 'advance' | 'about' | 'first-subject';
type Scope = { id?: string; subject?: string; step?: number; review?: boolean };
type Result = { error?: string; saved?: boolean };
type WriteError = { code: string } | null;

function feedback(error: WriteError): Result {
  if (!error) return { saved: true };
  if (error.code === 'record_unavailable') return { error: 'This record is no longer available. Refresh the page and try again.' };
  if (error.code === '23505') return { error: 'A record with these details already exists.' };
  if (error.code === '23503' || error.code === '23514') return { error: 'These details conflict with your saved records. Check the values and relationships, then try again.' };
  return { error: 'We couldn’t save your changes. Check your connection and try again.' };
}

function changedRecord({ data, error }: { data: unknown; error: WriteError }): WriteError {
  return error ?? (data ? null : { code: 'record_unavailable' });
}

export async function savePersonal(operation: Operation, scope: Scope, _previous: Result, form: FormData): Promise<Result> {
  const { client, user } = await requireAccount();
  const values = Object.fromEntries(form);
  const invalid = { error: 'Check the values you entered and try again.' };
  const id = scope.id;
  const subject = scope.subject;
  if ((id && !uuid.safeParse(id).success) || (subject && !uuid.safeParse(subject).success)) return invalid;
  const owned = { owner_id: user.id };
  async function ensure(table: 'profiles' | 'study_preferences') {
    return (await client.from(table).upsert(owned, { onConflict: 'owner_id', ignoreDuplicates: true })).error;
  }
  async function editOwned(table: 'profiles' | 'study_preferences', payload: object) {
    return (await ensure(table)) ?? changedRecord(await client.from(table).update(payload).eq('owner_id', user.id).select('owner_id').maybeSingle());
  }
  async function checkpoint(stage: number) {
    const target = form.get('direction') === 'back' ? stage - 1 : stage + 1;
    if (scope.review && (stage === 1 || stage === 2)) {
      revalidatePath('/account', 'layout');
      redirect(setupHref(target, true));
    }
    const next = [2, 4, 7, 8][stage - 1];
    if (!next) return invalid;
    const { data, error } = await client.from('profiles').select('display_name,onboarding_step')
      .eq('owner_id', user.id).maybeSingle();
    if (error || !data?.display_name) return { error: 'Save your display name before continuing.' };
    if (setupStage(data.onboarding_step) < stage) return { error: 'Finish the previous stage first.' };
    const result = await client.from('profiles').update({ onboarding_step: next })
      .eq('owner_id', user.id).lt('onboarding_step', next);
    if (result.error) return feedback(result.error);
    revalidatePath('/account', 'layout');
    redirect(stage === 4 ? '/account' : setupHref(target));
  }
  if (subject) {
    const { data, error } = await client.from('subjects').select('id').eq('id', subject)
      .eq('owner_id', user.id).is('archived_at', null).maybeSingle();
    if (error || !data) return { error: 'This subject is unavailable. Return to Subjects and try again.' };
  }
  let error: WriteError;
  switch (operation) {
    case 'about':
    case 'profile': {
      const input = profileInput.safeParse(values);
      if (!input.success) return { error: 'Enter a display name and a valid IANA timezone, such as Europe/London.' };
      error = await editOwned('profiles', input.data);
      if (!error && operation === 'about') return checkpoint(1);
      break;
    }
    case 'routine': {
      const input = readRoutine(form);
      if (!input) return invalid;
      error = await editOwned('study_preferences', input);
      if (!error && scope.step === 2) return checkpoint(2);
      break;
    }
    case 'first-subject': {
      const returning = form.get('direction') === 'back';
      if (returning && typeof values.name === 'string' && !values.name.trim()) redirect('/account/onboarding?stage=2');
      const existing = await client.from('subjects').select('id').eq('owner_id', user.id).is('archived_at', null).limit(1);
      if (existing.error) return feedback(existing.error);
      if (existing.data.length) return { error: 'A subject is already saved. Continue or manage it in Subjects.' };
      const input = subjectInput.safeParse(values);
      if (!input.success) return invalid;
      error = (await client.from('subjects').insert(input.data)).error;
      if (returning && !error) {
        revalidatePath('/account', 'layout');
        redirect('/account/onboarding?stage=2');
      }
      break;
    }
    case 'subject': {
      const input = subjectInput.safeParse(values);
      if (!input.success) return invalid;
      error = id
        ? changedRecord(await client.from('subjects').update(input.data).eq('id', id).eq('owner_id', user.id).is('archived_at', null).select('id').maybeSingle())
        : (await client.from('subjects').insert(input.data)).error;
      break;
    }
    case 'archive':
      if (!id || form.get('confirm') !== 'on') return invalid;
      error = changedRecord(await client.from('subjects').update({ archived_at: new Date().toISOString() }).eq('id', id).eq('owner_id', user.id).is('archived_at', null).select('id').maybeSingle());
      break;
    case 'exam': {
      const input = examInput.safeParse(values);
      if (!subject || !input.success) return invalid;
      if (!id && scope.step === 3) {
        const duplicates = await client.from('exams').select('id').eq('subject_id', subject).eq('owner_id', user.id)
          .eq('exam_date', input.data.exam_date).eq('title', input.data.title).limit(1);
        if (duplicates.error) return feedback(duplicates.error);
        if (duplicates.data.length) return { error: 'This exam is already saved for that date.' };
      }
      error = id
        ? changedRecord(await client.from('exams').update(input.data).eq('id', id).eq('subject_id', subject).eq('owner_id', user.id).select('id').maybeSingle())
        : (await client.from('exams').insert({ ...input.data, subject_id: subject })).error;
      break;
    }
    case 'topic': {
      const input = topicInput.safeParse(values);
      if (!subject || !input.success) return invalid;
      error = id
        ? changedRecord(await client.from('topics').update(input.data).eq('id', id).eq('subject_id', subject).eq('owner_id', user.id).select('id').maybeSingle())
        : (await client.from('topics').insert({ ...input.data, subject_id: subject })).error;
      break;
    }
    case 'relationship': {
      const input = edgeInput.safeParse(values);
      if (!subject || !input.success) return { error: 'Choose two different topics and a relationship type.' };
      error = (await client.from('topic_edges').insert({ ...input.data, subject_id: subject })).error;
      break;
    }
    case 'remove-exam':
    case 'remove-topic':
    case 'remove-relationship': {
      if (!id || !subject || form.get('confirm') !== 'on') return invalid;
      const table = operation === 'remove-exam' ? 'exams' : operation === 'remove-topic' ? 'topics' : 'topic_edges';
      error = changedRecord(await client.from(table).delete().eq('id', id).eq('subject_id', subject).eq('owner_id', user.id).select('id').maybeSingle());
      break;
    }
    case 'advance':
      if (scope.step !== 3 && scope.step !== 4) return invalid;
      return checkpoint(scope.step);
    default: return invalid;
  }
  if (!error) revalidatePath('/account', 'layout');
  return feedback(error);
}

export async function movePersonalTopic(subject: string, id: string, position: { x: number; y: number }): Promise<Result> {
  const { client, user } = await requireAccount();
  const parsed = positionInput.safeParse(position);
  if (!uuid.safeParse(subject).success || !uuid.safeParse(id).success || !parsed.success) return { error: 'This position could not be saved.' };
  const { data, error } = await client.from('topics').update({ position_x: parsed.data.x, position_y: parsed.data.y })
    .eq('owner_id', user.id).eq('subject_id', subject).eq('id', id).select('id').maybeSingle();
  if (error || !data) return { error: 'This position could not be saved. Try moving the topic again.' };
  revalidatePath('/account', 'layout');
  return { saved: true };
}

// Saves one knowledge-map edit session. Ownership is enforced by RLS and the owner filters, cross-subject links by the
// composite foreign keys, and duplicates, self-links and prerequisite cycles by the table constraints and trigger.
// The final graph is checked here first so a valid-looking session is not half applied. Removals run before
// additions; if the additions are refused, the removed relationships are restored. Topics are never deleted.
export async function savePersonalRelationships(subject: string, changes: RelationshipChanges): Promise<Result> {
  const { client, user } = await requireAccount();
  const parsed = relationshipChangesInput.safeParse(changes);
  if (!uuid.safeParse(subject).success || !parsed.success) return { error: 'These relationship changes could not be saved.' };
  const [topics, edges] = await Promise.all([
    client.from('topics').select('id').eq('owner_id', user.id).eq('subject_id', subject).returns<{ id: string }[]>(),
    client.from('topic_edges').select('id,source_id,target_id,kind').eq('owner_id', user.id).eq('subject_id', subject)
      .returns<{ id: string; source_id: string; target_id: string; kind: 'prerequisite' | 'related' }[]>(),
  ]);
  if (topics.error || edges.error) return { error: 'We couldn’t load this map. Check your connection and try again.' };
  const current = edges.data.map(edge => ({ id: edge.id, source: edge.source_id, target: edge.target_id, kind: edge.kind }));
  const failure = relationshipChangesError({ topics: topics.data, edges: current }, parsed.data);
  if (failure) return { error: failure };
  const removed = current.filter(edge => parsed.data.remove.includes(edge.id));
  if (removed.length) {
    const { data, error } = await client.from('topic_edges').delete().in('id', parsed.data.remove).eq('owner_id', user.id).eq('subject_id', subject).select('id');
    if (error || data?.length !== removed.length) return { error: 'This map changed while you were editing. Refresh the page and try again.' };
  }
  if (parsed.data.add.length) {
    const { error } = await client.from('topic_edges').insert(parsed.data.add.map(edge => ({ subject_id: subject, source_id: edge.source, target_id: edge.target, kind: edge.kind })));
    if (error) {
      if (removed.length) await client.from('topic_edges').insert(removed.map(edge => ({ subject_id: subject, source_id: edge.source, target_id: edge.target, kind: edge.kind })));
      revalidatePath('/account', 'layout');
      return feedback(error);
    }
  }
  revalidatePath('/account', 'layout');
  return { saved: true };
}
