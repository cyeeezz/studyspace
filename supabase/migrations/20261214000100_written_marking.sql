-- Milestone 4C: rubric-based marking of written answers with criterion-level results and feedback.
-- Additive. Reuses resource_generation_runs (shared allowance, reservation, concurrency) for marking runs and the
-- reserved marked_by and feedback columns on assessment_answers. Clients still only read; all writes go through
-- owner-checking functions, and a marked answer is never changed again.
begin;

alter table public.resource_generation_runs drop constraint resource_generation_runs_kind_check;
alter table public.resource_generation_runs add constraint resource_generation_runs_kind_check check (kind in ('notes','flashcards','quiz','diagnostic','marking'));
alter table public.resource_generation_runs drop constraint resource_generation_runs_source_ids_check;
alter table public.resource_generation_runs add constraint resource_generation_runs_source_ids_check
  check (cardinality(source_ids) between 1 and 24 or (kind = 'marking' and cardinality(source_ids) = 0));
alter table public.resource_generation_runs add column attempt_id uuid;
alter table public.resource_generation_runs add foreign key (owner_id, subject_id, attempt_id)
  references public.assessment_attempts(owner_id, subject_id, id) on delete set null (attempt_id);
create index resource_runs_attempt on public.resource_generation_runs (attempt_id) where attempt_id is not null;

alter table public.assessment_answers drop constraint assessment_answers_marked_by_check;
alter table public.assessment_answers add constraint assessment_answers_marked_by_check check (marked_by in ('rule','ai'));
alter table public.assessment_answers add column criteria jsonb check (criteria is null or octet_length(criteria::text) <= 8000);
alter table public.assessment_answers add column review_required boolean not null default false;
alter table public.assessment_answers add column marking_run_id uuid;
alter table public.assessment_answers add column marked_at timestamptz;
alter table public.assessment_answers add column marking_failure text check (marking_failure in ('missing','invalid','truncated','unavailable','rate_limit','not_sent','interrupted','schema','invalid_json'));
alter table public.assessment_answers add foreign key (owner_id, subject_id, marking_run_id)
  references public.resource_generation_runs(owner_id, subject_id, id) on delete set null (marking_run_id);

-- Recomputes the stored result of a submitted attempt from its answers. Marks from rules and AI marking both count as
-- marked; pending and unanswered marks stay separate.
create function studyspace_private.refresh_attempt_summary(p_attempt uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s jsonb;
begin
  select jsonb_build_object(
    'earned', coalesce(sum(marks) filter (where status = 'marked'), 0),
    'assessed', coalesce(sum(max_marks) filter (where status = 'marked'), 0),
    'pending', coalesce(sum(max_marks) filter (where status = 'pending'), 0),
    'unanswered', coalesce(sum(max_marks) filter (where status = 'unanswered'), 0),
    'available', coalesce(sum(max_marks), 0),
    'ai_assessed', coalesce(sum(max_marks) filter (where status = 'marked' and marked_by = 'ai'), 0),
    'review', count(*) filter (where review_required)) into s
  from public.assessment_answers where attempt_id = p_attempt;
  update public.assessment_attempts set summary = s where id = p_attempt and submitted_at is not null;
  return s;
end $$;

create function studyspace_private.normal_text(t text)
returns text language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(lower(coalesce(t, '')), '[^[:alnum:]]+', ' ', 'g'));
$$;
revoke all on function studyspace_private.refresh_attempt_summary(uuid), studyspace_private.normal_text(text) from public;

-- Marks pending written answers that need no judgement: a non-answer ("I don't know", "?") earns 0 and an answer
-- identical to the model answer (ignoring case, spacing and punctuation) earns full marks. Everything else is left
-- for rubric marking. Works only on the caller's own submitted attempt and can only use these two rules.
create function public.mark_written_by_rule(p_attempt uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare att public.assessment_attempts%rowtype; a record; kp jsonb; n integer := 0; text_value text; full_marks boolean;
begin
  select * into att from public.assessment_attempts where id = p_attempt and owner_id = auth.uid() and submitted_at is not null for update;
  if not found then return null; end if;
  for a in select an.id, an.part, an.response, k.key from public.assessment_answers an join public.assessment_answer_keys k on k.question_id = an.question_id
      where an.attempt_id = att.id and an.status = 'pending' loop
    select key into kp from studyspace_private.key_parts(a.key) where part = a.part;
    text_value := studyspace_private.normal_text(a.response #>> '{}');
    if text_value in ('', 'idk', 'i dont know', 'i don t know', 'i do not know', 'dont know', 'don t know', 'not sure', 'im not sure', 'i m not sure',
        'i am not sure', 'no idea', 'unsure', 'n a', 'na', 'pass', 'skip', 'no answer') then full_marks := false;
    elsif text_value = studyspace_private.normal_text(kp->>'model') then full_marks := true;
    else continue; end if;
    update public.assessment_answers set status = 'marked', marked_by = 'rule', marked_at = now(), marking_failure = null,
      marks = case when full_marks then max_marks else 0 end,
      criteria = (select jsonb_agg(jsonb_build_object('id', r->>'id', 'awarded', case when full_marks then (r->>'marks')::numeric else 0 end, 'max', (r->>'marks')::numeric))
        from jsonb_array_elements(kp->'rubric') r),
      feedback = jsonb_build_object('explanation', case when full_marks then 'Your answer matches the model answer.' else 'No answer was given, so no marks could be awarded.' end,
        'correct', '[]'::jsonb, 'missing', '[]'::jsonb, 'misconceptions', '[]'::jsonb, 'improvement',
        case when full_marks then '' else 'Attempt an answer next time: partial explanations can still earn marks.' end, 'sources', '[]'::jsonb)
      where id = a.id;
    n := n + 1;
  end loop;
  if n > 0 then perform studyspace_private.refresh_attempt_summary(att.id); end if;
  return n;
end $$;

-- Reserves one marking run for up to 12 pending written answers of the caller's submitted attempt, sharing the
-- generation allowance, cooldown and single active run with notes, flashcards and assessments. Each attempt allows at
-- most 4 marking runs, so retries stay bounded.
create function public.reserve_written_marking(p_attempt uuid, p_answers uuid[], p_hash text, p_sources uuid[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); att public.assessment_attempts%rowtype; r public.resource_generation_runs%rowtype; t uuid;
  lim integer; used integer; last_at timestamptz; avail timestamptz;
begin
  select * into att from public.assessment_attempts where id = p_attempt and owner_id = u and submitted_at is not null;
  if not found then return jsonb_build_object('state','missing'); end if;
  if p_answers is null or cardinality(p_answers) not between 1 and 12 or cardinality(p_answers) <> (select count(distinct x) from unnest(p_answers) x)
    or p_hash !~ '^[a-f0-9]{64}$' or coalesce(cardinality(p_sources), 0) > 24 then return jsonb_build_object('state','invalid'); end if;
  if (select count(*) from public.assessment_answers an join public.assessment_answer_keys k on k.question_id = an.question_id
      where an.id = any(p_answers) and an.attempt_id = att.id and an.status = 'pending' and an.response is not null
        and (select key->>'type' from studyspace_private.key_parts(k.key) where part = an.part) in ('short','long')) <> cardinality(p_answers)
    then return jsonb_build_object('state','done'); end if;
  -- Sources must be passages cited by the questions being marked.
  if coalesce(cardinality(p_sources), 0) > 0 and (select count(distinct c.chunk_id) from public.assessment_citations c
      join public.assessment_answers an on an.question_id = c.question_id where an.id = any(p_answers) and c.chunk_id = any(p_sources)) <> cardinality(p_sources)
    then return jsonb_build_object('state','invalid'); end if;
  select aq.topic_id into t from public.assessment_answers an join public.assessment_questions aq on aq.id = an.question_id
    where an.id = any(p_answers) and aq.topic_id is not null limit 1;
  if t is null then return jsonb_build_object('state','missing'); end if;
  perform pg_catalog.pg_advisory_xact_lock(3494382, 404);
  update public.resource_generation_runs set status = 'failed', failure = 'interrupted'
    where owner_id = u and status = 'generating' and created_at < now() - interval '3 minutes';
  if exists (select from public.resource_generation_runs where owner_id = u and status = 'generating') then return jsonb_build_object('state','busy'); end if;
  if (select count(*) from public.resource_generation_runs where attempt_id = att.id and kind = 'marking' and failure is distinct from 'not_sent') >= 4 then
    return jsonb_build_object('state','limit','reason','attempt'); end if;
  select max(created_at) into last_at from public.resource_generation_runs where owner_id = u and created_at > now() - interval '15 seconds';
  if last_at is not null then return jsonb_build_object('state','limit','reason','cooldown','available_at',last_at + interval '15 seconds'); end if;
  lim := coalesce((select resource_daily_limit from public.topic_analysis_allowances where owner_id = u), 8);
  select count(*) into used from public.resource_generation_runs
    where owner_id = u and created_at > now() - interval '24 hours' and failure is distinct from 'not_sent';
  if used >= lim then
    select created_at + interval '24 hours' into avail from public.resource_generation_runs
      where owner_id = u and created_at > now() - interval '24 hours' and failure is distinct from 'not_sent'
      order by created_at desc offset lim - 1 limit 1;
    return jsonb_build_object('state','limit','reason','daily','available_at',avail); end if;
  if (select count(*) from public.resource_generation_runs where created_at > now() - interval '24 hours' and failure is distinct from 'not_sent') >= 60 then
    return jsonb_build_object('state','limit','reason','global'); end if;
  if (select count(*) from public.resource_generation_runs where status = 'generating' and created_at > now() - interval '3 minutes') >= 3 then
    return jsonb_build_object('state','limit','reason','busy'); end if;
  insert into public.resource_generation_runs(owner_id, subject_id, topic_id, attempt_id, kind, selection_hash, source_ids, settings)
    values (u, att.subject_id, t, att.id, 'marking', p_hash, coalesce(p_sources, '{}'::uuid[]), jsonb_build_object('answers', to_jsonb(p_answers))) returning * into r;
  return jsonb_build_object('state','reserved','id',r.id,'reservation',r.reservation);
end $$;

-- Saves validated criterion-level results. Each criterion's award must be a whole number between 0 and its marks, the
-- criteria must match the stored rubric exactly, and the total is computed here, never taken from the request.
-- Answers without a valid result stay pending with a failure reason, so they can be retried explicitly.
create function public.finish_written_marking(p_run uuid, p_reservation uuid, p_results jsonb, p_usage jsonb, p_failure text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.resource_generation_runs%rowtype; item jsonb; an public.assessment_answers%rowtype; kp jsonb; total numeric; ok boolean;
  marked integer := 0; wanted uuid[]; s jsonb;
begin
  select * into r from public.resource_generation_runs where id = p_run and owner_id = auth.uid() and reservation = p_reservation
    and kind = 'marking' and status = 'generating' and created_at > now() - interval '3 minutes' for update;
  if not found then return null; end if;
  wanted := array(select (jsonb_array_elements_text(r.settings->'answers'))::uuid);
  update public.assessment_answers set marking_failure = null where id = any(wanted) and attempt_id = r.attempt_id and status = 'pending';
  for item in select value from jsonb_array_elements(case when jsonb_typeof(p_results) = 'array' then p_results else '[]'::jsonb end) loop
    begin
      select * into an from public.assessment_answers where id = (item->>'answer')::uuid and attempt_id = r.attempt_id and status = 'pending' for update;
      if not found or not (an.id = any(wanted)) then continue; end if;
      select key into kp from studyspace_private.key_parts((select key from public.assessment_answer_keys where question_id = an.question_id)) where part = an.part;
      ok := jsonb_typeof(item->'criteria') = 'array' and jsonb_array_length(item->'criteria') = jsonb_array_length(kp->'rubric')
        and not exists (select from jsonb_array_elements(kp->'rubric') rb where (select count(*) from jsonb_array_elements(item->'criteria') c
          where c->>'id' = rb->>'id' and (c->>'awarded')::numeric = trunc((c->>'awarded')::numeric) and (c->>'awarded')::numeric between 0 and (rb->>'marks')::numeric) <> 1);
      if not ok then
        update public.assessment_answers set marking_failure = 'invalid' where id = an.id;
        continue;
      end if;
      select sum((c->>'awarded')::numeric) into total from jsonb_array_elements(item->'criteria') c;
      if total > an.max_marks then update public.assessment_answers set marking_failure = 'invalid' where id = an.id; continue; end if;
      update public.assessment_answers set status = 'marked', marked_by = 'ai', marks = total, marked_at = now(), marking_run_id = r.id, marking_failure = null,
        review_required = coalesce((item->>'review_required')::boolean, false),
        criteria = (select jsonb_agg(jsonb_build_object('id', c->>'id', 'awarded', (c->>'awarded')::numeric, 'max',
            (select (rb->>'marks')::numeric from jsonb_array_elements(kp->'rubric') rb where rb->>'id' = c->>'id'), 'evidence', left(coalesce(c->>'evidence', ''), 300)))
          from jsonb_array_elements(item->'criteria') c),
        feedback = item->'feedback'
        where id = an.id;
      marked := marked + 1;
    exception when invalid_text_representation or check_violation or numeric_value_out_of_range then
      update public.assessment_answers set marking_failure = 'invalid' where id = (item->>'answer')::uuid and attempt_id = r.attempt_id and status = 'pending';
    end;
  end loop;
  update public.assessment_answers set marking_failure = coalesce(marking_failure, coalesce(p_failure, 'missing'))
    where id = any(wanted) and attempt_id = r.attempt_id and status = 'pending' and (marking_run_id is distinct from r.id);
  update public.resource_generation_runs set status = case when marked > 0 then 'applied' else 'failed' end, usage = p_usage,
    failure = case when marked > 0 then null else coalesce(p_failure, 'invalid') end,
    draft = jsonb_build_object('marked', marked, 'requested', cardinality(wanted)) where id = r.id;
  s := studyspace_private.refresh_attempt_summary(r.attempt_id);
  return jsonb_build_object('status', case when marked > 0 then 'applied' else 'failed' end, 'marked', marked, 'requested', cardinality(wanted), 'summary', s);
end $$;

revoke all on function public.mark_written_by_rule(uuid), public.reserve_written_marking(uuid,uuid[],text,uuid[]),
  public.finish_written_marking(uuid,uuid,jsonb,jsonb,text) from public, anon;
grant execute on function public.mark_written_by_rule(uuid), public.reserve_written_marking(uuid,uuid[],text,uuid[]),
  public.finish_written_marking(uuid,uuid,jsonb,jsonb,text) to authenticated;
commit;
