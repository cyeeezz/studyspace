-- Milestone 4B: source-grounded practice quizzes and diagnostic assessments.
-- Additive. Reuses resource_generation_runs (shared allowance, reservation and duplicate protection).
-- Clients read their own assessments, questions, attempts and answers; answer keys are never readable directly and are
-- returned by review_assessment_attempt only after a practice question is checked or an attempt is submitted.
begin;

alter table public.resource_generation_runs drop constraint resource_generation_runs_kind_check;
alter table public.resource_generation_runs add constraint resource_generation_runs_kind_check check (kind in ('notes','flashcards','quiz','diagnostic'));
alter table public.resource_generation_runs drop constraint resource_generation_runs_source_ids_check;
alter table public.resource_generation_runs add constraint resource_generation_runs_source_ids_check check (cardinality(source_ids) between 1 and 24);
alter table public.resource_generation_runs drop constraint resource_generation_runs_failure_check;
alter table public.resource_generation_runs add constraint resource_generation_runs_failure_check
  check (failure in ('truncated','invalid_json','schema','sources','invalid','unavailable','rate_limit','not_sent','interrupted','incomplete','coverage'));
alter table public.resource_generation_runs add column topic_ids uuid[] check (topic_ids is null or cardinality(topic_ids) between 1 and 8);
alter table public.resource_generation_runs add column settings jsonb check (settings is null or octet_length(settings::text) <= 1024);

create table public.assessments (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  subject_id uuid not null,
  kind text not null check (kind in ('quiz','diagnostic')),
  title text not null check (char_length(btrim(title)) between 1 and 160),
  settings jsonb not null default '{}'::jsonb check (octet_length(settings::text) <= 1024),
  current_version integer not null default 1 check (current_version >= 1),
  generation_run_id uuid,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, subject_id, id),
  foreign key (owner_id, subject_id) references public.subjects(owner_id, id) on delete cascade,
  foreign key (owner_id, subject_id, generation_run_id) references public.resource_generation_runs(owner_id, subject_id, id) on delete set null (generation_run_id)
);
create index assessments_by_subject on public.assessments (owner_id, subject_id, created_at desc);

-- Immutable versions: attempts point at the version they used, so later versions never change historical attempts.
create table public.assessment_versions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  subject_id uuid not null,
  assessment_id uuid not null,
  version integer not null check (version >= 1),
  origin text not null check (origin in ('generated','edited')),
  created_at timestamptz not null default now(),
  unique (assessment_id, version),
  unique (owner_id, subject_id, id),
  foreign key (owner_id, subject_id, assessment_id) references public.assessments(owner_id, subject_id, id) on delete cascade
);

create table public.assessment_topics (
  owner_id uuid not null,
  subject_id uuid not null,
  assessment_id uuid not null,
  topic_id uuid not null,
  primary key (assessment_id, topic_id),
  foreign key (owner_id, subject_id, assessment_id) references public.assessments(owner_id, subject_id, id) on delete cascade,
  foreign key (owner_id, subject_id, topic_id) references public.topics(owner_id, subject_id, id) on delete cascade
);
create index assessment_topics_topic on public.assessment_topics (owner_id, topic_id);

-- The student-facing part of a question: prompt, options, blank labels, units and part prompts. No answers.
create table public.assessment_questions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  subject_id uuid not null,
  version_id uuid not null,
  position smallint not null check (position between 0 and 39),
  topic_id uuid,
  topic_title text not null check (char_length(topic_title) between 1 and 80),
  type text not null check (type in ('multiple-choice','multiple-select','boolean','blank','short','long','structured','numeric')),
  difficulty text not null check (difficulty in ('Easy','Medium','Hard')),
  skill text not null check (skill in ('recall','concept','application','calculation','comparison','process','interpretation','explanation')),
  prompt text not null check (char_length(btrim(prompt)) between 1 and 1000),
  marks smallint not null check (marks between 1 and 30),
  content jsonb not null check (octet_length(content::text) <= 8000),
  unique (version_id, position),
  unique (owner_id, subject_id, id),
  foreign key (owner_id, subject_id, version_id) references public.assessment_versions(owner_id, subject_id, id) on delete cascade,
  foreign key (owner_id, subject_id, topic_id) references public.topics(owner_id, subject_id, id) on delete set null (topic_id)
);

-- Answer keys, explanations, model answers and rubrics. No client grant: read only through review_assessment_attempt.
create table public.assessment_answer_keys (
  question_id uuid primary key,
  owner_id uuid not null,
  subject_id uuid not null,
  key jsonb not null check (octet_length(key::text) <= 16000),
  foreign key (owner_id, subject_id, question_id) references public.assessment_questions(owner_id, subject_id, id) on delete cascade
);

create table public.assessment_citations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  subject_id uuid not null,
  question_id uuid not null,
  ordinal smallint not null check (ordinal between 1 and 10),
  chunk_id uuid,
  document_title text not null check (char_length(document_title) between 1 and 180),
  page_number integer,
  unique (question_id, ordinal),
  foreign key (owner_id, subject_id, question_id) references public.assessment_questions(owner_id, subject_id, id) on delete cascade,
  foreign key (owner_id, subject_id, chunk_id) references public.document_chunks(owner_id, subject_id, id) on delete set null (chunk_id)
);
create index assessment_citations_chunk on public.assessment_citations (chunk_id);

create table public.assessment_attempts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  subject_id uuid not null,
  assessment_id uuid not null,
  version_id uuid not null,
  mode text not null check (mode in ('practice','diagnostic')),
  started_at timestamptz not null default now(),
  submitted_at timestamptz,
  summary jsonb check (summary is null or octet_length(summary::text) <= 4000),
  unique (owner_id, subject_id, id),
  foreign key (owner_id, subject_id, assessment_id) references public.assessments(owner_id, subject_id, id) on delete cascade,
  foreign key (owner_id, subject_id, version_id) references public.assessment_versions(owner_id, subject_id, id) on delete cascade
);
create index assessment_attempts_open on public.assessment_attempts (owner_id, assessment_id) where submitted_at is null;

-- One row per question part. status: saved (draft response), marked (deterministic), pending (written, awaiting
-- marking) or unanswered. marked_by and feedback are reserved for written-answer marking in a later milestone.
create table public.assessment_answers (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  subject_id uuid not null,
  attempt_id uuid not null,
  question_id uuid not null,
  part text not null check (part ~ '^(main|[a-d])$'),
  topic_id uuid,
  response jsonb check (response is null or octet_length(response::text) <= 24000),
  status text not null default 'saved' check (status in ('saved','marked','pending','unanswered')),
  marks numeric(5,2) check (marks >= 0),
  max_marks smallint not null check (max_marks between 1 and 30),
  marked_by text check (marked_by in ('rule')),
  feedback jsonb check (feedback is null or octet_length(feedback::text) <= 8000),
  checked_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (attempt_id, question_id, part),
  foreign key (owner_id, subject_id, attempt_id) references public.assessment_attempts(owner_id, subject_id, id) on delete cascade,
  foreign key (owner_id, subject_id, question_id) references public.assessment_questions(owner_id, subject_id, id) on delete cascade,
  foreign key (owner_id, subject_id, topic_id) references public.topics(owner_id, subject_id, id) on delete set null (topic_id)
);
create index assessment_answers_topic on public.assessment_answers (owner_id, topic_id) where status = 'marked';

create table public.assessment_events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  subject_id uuid not null,
  attempt_id uuid not null,
  kind text not null check (kind in ('started','resumed','checked','submitted')),
  question_id uuid,
  created_at timestamptz not null default now(),
  foreign key (owner_id, subject_id, attempt_id) references public.assessment_attempts(owner_id, subject_id, id) on delete cascade
);
create index assessment_events_attempt on public.assessment_events (attempt_id, created_at);

do $$
declare t text;
begin
  foreach t in array array['assessments','assessment_versions','assessment_topics','assessment_questions','assessment_answer_keys',
    'assessment_citations','assessment_attempts','assessment_answers','assessment_events'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    if t <> 'assessment_answer_keys' then
      execute format('create policy own_%s on public.%I for select to authenticated using (owner_id = (select auth.uid()))', t, t);
      execute format('grant select on public.%I to authenticated', t);
    end if;
  end loop;
end $$;

-- Deterministic marking of one part. Mirrors objectiveMarks in src/lib/assessment.ts.
-- Returns {status, marks}: written answers are pending (never scored here); empty responses are unanswered.
create function studyspace_private.mark_part(k jsonb, r jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  t text := k->>'type'; m numeric := (k->>'marks')::numeric; ok boolean := false;
  sel text[]; cor text[]; blank jsonb; i integer := 0; v text; num numeric; fac numeric;
begin
  if r is null or not (
    (jsonb_typeof(r) = 'string' and btrim(r #>> '{}') <> '')
    or (jsonb_typeof(r) = 'array' and exists (select from jsonb_array_elements_text(r) x where btrim(x) <> ''))
  ) then return jsonb_build_object('status','unanswered','marks',null); end if;
  if t in ('short','long') then return jsonb_build_object('status','pending','marks',null); end if;
  if t in ('multiple-choice','multiple-select','boolean') then
    sel := case when jsonb_typeof(r) = 'array' then array(select distinct x from jsonb_array_elements_text(r) x) else array[r #>> '{}'] end;
    cor := array(select jsonb_array_elements_text(k->'correct'));
    ok := cardinality(sel) = cardinality(cor) and sel <@ cor and cor <@ sel;
  elsif t = 'blank' and jsonb_typeof(r) = 'array' then
    ok := true;
    for blank in select value from jsonb_array_elements(k->'blanks') loop
      v := btrim(coalesce(r->>i, ''));
      if v = '' or not exists (select from jsonb_array_elements_text(blank->'accepted') a
        where case when coalesce((blank->>'ignoreCase')::boolean, false) then lower(a) = lower(v) else a = v end) then ok := false; end if;
      i := i + 1;
    end loop;
  elsif t = 'numeric' and jsonb_typeof(r) = 'array' then
    v := replace(btrim(coalesce(r->>0, '')), '−', '-');
    if char_length(v) <= 40 and v ~* '^[+-]?([0-9]+(\.[0-9]*)?|\.[0-9]+)(e[+-]?[0-9]{1,2})?$' then
      num := v::numeric;
      if jsonb_array_length(coalesce(k->'units', '[]'::jsonb)) > 0 then
        select (u->>'factor')::numeric into fac from jsonb_array_elements(k->'units') u where u->>'label' = r->>1;
      else fac := 1; end if;
      ok := fac is not null and abs(num * fac - (k->>'value')::numeric) <= (k->>'tolerance')::numeric + 0.000000001 * abs((k->>'value')::numeric);
    end if;
  end if;
  return jsonb_build_object('status','marked','marks', case when ok then m else 0 end);
end $$;

-- The marking units of a question: its parts for a structured question, otherwise the question itself as 'main'.
create function studyspace_private.key_parts(k jsonb)
returns table(part text, key jsonb) language sql immutable set search_path = '' as $$
  select 'main', k where k->>'type' <> 'structured'
  union all
  select p->>'id', p from jsonb_array_elements(case when k->>'type' = 'structured' then k->'parts' else '[]'::jsonb end) p;
$$;
revoke all on function studyspace_private.mark_part(jsonb,jsonb), studyspace_private.key_parts(jsonb) from public;

create function public.reserve_assessment_generation(p_subject uuid, p_kind text, p_topics uuid[], p_hash text, p_sources uuid[], p_settings jsonb, p_repeat boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); r public.resource_generation_runs%rowtype; lim integer; used integer; last_at timestamptz; avail timestamptz; nc integer; existing uuid;
begin
  if u is null or p_kind not in ('quiz','diagnostic') or p_topics is null or cardinality(p_topics) not between 1 and 8
    or cardinality(p_topics) <> (select count(distinct x) from unnest(p_topics) x)
    or not exists (select from public.subjects where owner_id = u and id = p_subject and archived_at is null)
    or (select count(*) from public.topics where owner_id = u and subject_id = p_subject and id = any(p_topics)) <> cardinality(p_topics)
    then return jsonb_build_object('state','missing'); end if;
  if cardinality(p_sources) is null or cardinality(p_sources) not between 1 and 24 or p_hash !~ '^[a-f0-9]{64}$' then return jsonb_build_object('state','invalid'); end if;
  -- Sources must be ready chunks linked to one of the selected topics or their subtopics.
  select count(distinct c.id) into nc from public.topic_material_sources m join public.document_chunks c on c.id = m.chunk_id
    join public.documents d on d.id = c.document_id
    where m.owner_id = u and m.subject_id = p_subject and m.chunk_id = any(p_sources) and d.status = 'ready'
      and (m.topic_id = any(p_topics) or m.topic_id in (select id from public.topics where owner_id = u and parent_id = any(p_topics)));
  if nc < cardinality(p_sources) then return jsonb_build_object('state','invalid'); end if;
  perform pg_catalog.pg_advisory_xact_lock(3494382, 404);
  update public.resource_generation_runs set status = 'failed', failure = 'interrupted'
    where owner_id = u and status = 'generating' and created_at < now() - interval '3 minutes';
  if exists (select from public.resource_generation_runs where owner_id = u and status = 'generating') then return jsonb_build_object('state','busy'); end if;
  if not coalesce(p_repeat, false) then
    select a.id into existing from public.resource_generation_runs g join public.assessments a on a.generation_run_id = g.id
      where g.owner_id = u and g.subject_id = p_subject and g.kind = p_kind and g.selection_hash = p_hash and g.status = 'applied' and a.archived_at is null
      order by g.created_at desc limit 1;
    if existing is not null then return jsonb_build_object('state','existing','assessment',existing); end if;
  end if;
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
  insert into public.resource_generation_runs(owner_id, subject_id, topic_id, topic_ids, kind, selection_hash, source_ids, settings)
    values (u, p_subject, p_topics[1], p_topics, p_kind, p_hash, p_sources, p_settings) returning * into r;
  return jsonb_build_object('state','reserved','id',r.id,'reservation',r.reservation);
end $$;

-- Writes a validated assessment. Every question must belong to a selected topic and cite only the run's sources;
-- a diagnostic must cover every selected topic. The run keeps a summary only, never the answer keys.
create function studyspace_private.apply_assessment(r public.resource_generation_runs)
returns uuid language plpgsql security definer set search_path = '' as $$
declare a uuid; ver uuid; q jsonb; qid uuid; pos integer := 0; c jsonb; n integer; t uuid; title text;
begin
  n := jsonb_array_length(r.draft->'questions');
  if n not between 1 and 12 then raise exception 'Invalid question count' using errcode = '23514'; end if;
  if r.kind = 'diagnostic' and exists (select from unnest(r.topic_ids) x
      where not exists (select from jsonb_array_elements(r.draft->'questions') e where (e->>'topic_id')::uuid = x)) then
    raise exception 'Topic not covered' using errcode = '23514'; end if;
  insert into public.assessments(owner_id, subject_id, kind, title, settings, generation_run_id)
    values (r.owner_id, r.subject_id, r.kind, left(btrim(r.draft->>'title'), 160), coalesce(r.settings, '{}'::jsonb), r.id) returning id into a;
  insert into public.assessment_versions(owner_id, subject_id, assessment_id, version, origin) values (r.owner_id, r.subject_id, a, 1, 'generated') returning id into ver;
  insert into public.assessment_topics(owner_id, subject_id, assessment_id, topic_id) select r.owner_id, r.subject_id, a, x from unnest(r.topic_ids) x;
  for q in select value from jsonb_array_elements(r.draft->'questions') loop
    t := (q->>'topic_id')::uuid;
    if not (t = any(r.topic_ids)) then raise exception 'Invalid topic' using errcode = '23514'; end if;
    select tp.title into title from public.topics tp where tp.owner_id = r.owner_id and tp.subject_id = r.subject_id and tp.id = t;
    insert into public.assessment_questions(owner_id, subject_id, version_id, position, topic_id, topic_title, type, difficulty, skill, prompt, marks, content)
      values (r.owner_id, r.subject_id, ver, pos, t, title, q->>'type', q->>'difficulty', q->>'skill', q->>'prompt', (q->>'marks')::smallint, q->'content')
      returning id into qid;
    if (q->'key'->>'type') is distinct from (q->>'type') then raise exception 'Key mismatch' using errcode = '23514'; end if;
    insert into public.assessment_answer_keys(question_id, owner_id, subject_id, key) values (qid, r.owner_id, r.subject_id, q->'key');
    if jsonb_array_length(coalesce(q->'citations', '[]'::jsonb)) = 0 then raise exception 'Uncited question' using errcode = '23514'; end if;
    for c in select value from jsonb_array_elements(q->'citations') loop
      if not ((c->>'chunk_id')::uuid = any(r.source_ids)) then raise exception 'Invalid source' using errcode = '23514'; end if;
      insert into public.assessment_citations(owner_id, subject_id, question_id, ordinal, chunk_id, document_title, page_number)
        select r.owner_id, r.subject_id, qid, (c->>'ordinal')::smallint, ch.id, d.title, ch.page_number
        from public.document_chunks ch join public.documents d on d.id = ch.document_id
        where ch.id = (c->>'chunk_id')::uuid and ch.owner_id = r.owner_id and ch.subject_id = r.subject_id and d.status = 'ready';
      if not found then raise exception 'Source unavailable' using errcode = '23514'; end if;
    end loop;
    pos := pos + 1;
  end loop;
  return a;
end $$;
revoke all on function studyspace_private.apply_assessment(public.resource_generation_runs) from public;

create function public.finish_assessment_generation(p_run uuid, p_reservation uuid, p_draft jsonb, p_usage jsonb, p_failure text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.resource_generation_runs%rowtype; a uuid;
begin
  select * into r from public.resource_generation_runs where id = p_run and owner_id = auth.uid() and reservation = p_reservation
    and kind in ('quiz','diagnostic') and status = 'generating' and created_at > now() - interval '3 minutes' for update;
  if not found then return null; end if;
  if p_draft is null or jsonb_typeof(p_draft->'questions') is distinct from 'array' then
    update public.resource_generation_runs set status = 'failed', usage = p_usage, failure = coalesce(p_failure, 'invalid') where id = r.id;
    return jsonb_build_object('status','failed');
  end if;
  begin
    r.draft := p_draft;
    a := studyspace_private.apply_assessment(r);
  exception when others then
    update public.resource_generation_runs set status = 'failed', usage = p_usage, failure = 'invalid' where id = r.id;
    return jsonb_build_object('status','failed');
  end;
  update public.resource_generation_runs set status = 'applied', usage = p_usage,
    draft = jsonb_build_object('assessment', a, 'questions', jsonb_array_length(p_draft->'questions')) where id = r.id;
  return jsonb_build_object('status','applied','assessment',a);
end $$;

-- Resumes the open attempt on the current version or starts a new one. Never calls the AI service.
create function public.start_assessment_attempt(p_assessment uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare a public.assessments%rowtype; ver uuid; att uuid;
begin
  select * into a from public.assessments where id = p_assessment and owner_id = auth.uid() and archived_at is null;
  if not found then return null; end if;
  select id into ver from public.assessment_versions where assessment_id = a.id and version = a.current_version;
  select id into att from public.assessment_attempts where owner_id = a.owner_id and assessment_id = a.id and version_id = ver and submitted_at is null
    order by started_at desc limit 1;
  if found then
    insert into public.assessment_events(owner_id, subject_id, attempt_id, kind) values (a.owner_id, a.subject_id, att, 'resumed');
    return att;
  end if;
  insert into public.assessment_attempts(owner_id, subject_id, assessment_id, version_id, mode)
    values (a.owner_id, a.subject_id, a.id, ver, case when a.kind = 'quiz' then 'practice' else 'diagnostic' end) returning id into att;
  insert into public.assessment_events(owner_id, subject_id, attempt_id, kind) values (a.owner_id, a.subject_id, att, 'started');
  return att;
end $$;

-- Saves draft responses ({question_id: {part: response}}) for parts that are not yet checked.
create function studyspace_private.save_responses(att public.assessment_attempts, p_responses jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare q record; kp record;
begin
  if p_responses is null or jsonb_typeof(p_responses) <> 'object' then return; end if;
  for q in select aq.id, aq.topic_id, k.key from public.assessment_questions aq join public.assessment_answer_keys k on k.question_id = aq.id
      where aq.version_id = att.version_id and p_responses ? aq.id::text loop
    for kp in select * from studyspace_private.key_parts(q.key) loop
      if (p_responses->(q.id::text)) ? kp.part then
        insert into public.assessment_answers(owner_id, subject_id, attempt_id, question_id, part, topic_id, response, max_marks)
          values (att.owner_id, att.subject_id, att.id, q.id, kp.part, q.topic_id, p_responses->(q.id::text)->kp.part, (kp.key->>'marks')::smallint)
        on conflict (attempt_id, question_id, part) do update set response = excluded.response, updated_at = now()
          where public.assessment_answers.checked_at is null;
      end if;
    end loop;
  end loop;
end $$;

-- Marks every part of the given questions (all questions when null) that has not been checked yet.
create function studyspace_private.mark_questions(att public.assessment_attempts, p_question uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare q record; kp record; ans public.assessment_answers%rowtype; result jsonb;
begin
  for q in select aq.id, aq.topic_id, k.key from public.assessment_questions aq join public.assessment_answer_keys k on k.question_id = aq.id
      where aq.version_id = att.version_id and (p_question is null or aq.id = p_question) loop
    for kp in select * from studyspace_private.key_parts(q.key) loop
      select * into ans from public.assessment_answers where attempt_id = att.id and question_id = q.id and part = kp.part;
      if found and ans.checked_at is not null then continue; end if;
      result := studyspace_private.mark_part(kp.key, ans.response);
      insert into public.assessment_answers(owner_id, subject_id, attempt_id, question_id, part, topic_id, response, status, marks, max_marks, marked_by, checked_at)
        values (att.owner_id, att.subject_id, att.id, q.id, kp.part, q.topic_id, ans.response, result->>'status', (result->>'marks')::numeric,
          (kp.key->>'marks')::smallint, case when result->>'status' = 'marked' then 'rule' end, now())
      on conflict (attempt_id, question_id, part) do update set status = excluded.status, marks = excluded.marks, marked_by = excluded.marked_by,
        checked_at = excluded.checked_at, updated_at = now();
    end loop;
  end loop;
end $$;
revoke all on function studyspace_private.save_responses(public.assessment_attempts, jsonb), studyspace_private.mark_questions(public.assessment_attempts, uuid) from public;

create function public.save_assessment_responses(p_attempt uuid, p_responses jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
declare att public.assessment_attempts%rowtype;
begin
  select * into att from public.assessment_attempts where id = p_attempt and owner_id = auth.uid() and submitted_at is null for update;
  if not found then return false; end if;
  perform studyspace_private.save_responses(att, p_responses);
  return true;
end $$;

-- Practice only: saves, locks and marks one question so its answer and explanation can be shown.
create function public.check_assessment_question(p_attempt uuid, p_question uuid, p_responses jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
declare att public.assessment_attempts%rowtype;
begin
  select * into att from public.assessment_attempts where id = p_attempt and owner_id = auth.uid() and submitted_at is null and mode = 'practice' for update;
  if not found or not exists (select from public.assessment_questions where id = p_question and version_id = att.version_id) then return false; end if;
  perform studyspace_private.save_responses(att, jsonb_build_object(p_question::text, coalesce(p_responses, '{}'::jsonb)));
  perform studyspace_private.mark_questions(att, p_question);
  insert into public.assessment_events(owner_id, subject_id, attempt_id, kind, question_id) values (att.owner_id, att.subject_id, att.id, 'checked', p_question);
  return true;
end $$;

-- Saves final responses, marks every remaining part and records the provisional result.
-- Pending written marks and unanswered parts are reported separately and never counted as incorrect.
create function public.submit_assessment_attempt(p_attempt uuid, p_responses jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare att public.assessment_attempts%rowtype; s jsonb;
begin
  select * into att from public.assessment_attempts where id = p_attempt and owner_id = auth.uid() for update;
  if not found then return null; end if;
  if att.submitted_at is not null then return att.summary; end if;
  perform studyspace_private.save_responses(att, p_responses);
  perform studyspace_private.mark_questions(att, null);
  select jsonb_build_object(
    'earned', coalesce(sum(marks) filter (where status = 'marked'), 0),
    'assessed', coalesce(sum(max_marks) filter (where status = 'marked'), 0),
    'pending', coalesce(sum(max_marks) filter (where status = 'pending'), 0),
    'unanswered', coalesce(sum(max_marks) filter (where status = 'unanswered'), 0),
    'available', coalesce(sum(max_marks), 0)) into s
  from public.assessment_answers where attempt_id = att.id;
  update public.assessment_attempts set submitted_at = now(), summary = s where id = att.id;
  insert into public.assessment_events(owner_id, subject_id, attempt_id, kind) values (att.owner_id, att.subject_id, att.id, 'submitted');
  return s;
end $$;

-- Answer keys for one attempt: every question once submitted; for an open practice attempt, only checked questions.
create function public.review_assessment_attempt(p_attempt uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare att public.assessment_attempts%rowtype;
begin
  select * into att from public.assessment_attempts where id = p_attempt and owner_id = auth.uid();
  if not found then return null; end if;
  return coalesce((select jsonb_object_agg(aq.id, k.key)
    from public.assessment_questions aq join public.assessment_answer_keys k on k.question_id = aq.id
    where aq.version_id = att.version_id and (att.submitted_at is not null or (att.mode = 'practice' and
      not exists (select from studyspace_private.key_parts(k.key) kp where not exists (
        select from public.assessment_answers an where an.attempt_id = att.id and an.question_id = aq.id and an.part = kp.part and an.checked_at is not null))))),
    '{}'::jsonb);
end $$;

create function public.archive_assessment(p_assessment uuid)
returns boolean language sql security definer set search_path = '' as $$
  update public.assessments set archived_at = now(), updated_at = now() where id = p_assessment and owner_id = auth.uid() and archived_at is null returning true;
$$;

revoke all on function public.reserve_assessment_generation(uuid,text,uuid[],text,uuid[],jsonb,boolean), public.finish_assessment_generation(uuid,uuid,jsonb,jsonb,text),
  public.start_assessment_attempt(uuid), public.save_assessment_responses(uuid,jsonb), public.check_assessment_question(uuid,uuid,jsonb),
  public.submit_assessment_attempt(uuid,jsonb), public.review_assessment_attempt(uuid), public.archive_assessment(uuid) from public, anon;
grant execute on function public.reserve_assessment_generation(uuid,text,uuid[],text,uuid[],jsonb,boolean), public.finish_assessment_generation(uuid,uuid,jsonb,jsonb,text),
  public.start_assessment_attempt(uuid), public.save_assessment_responses(uuid,jsonb), public.check_assessment_question(uuid,uuid,jsonb),
  public.submit_assessment_attempt(uuid,jsonb), public.review_assessment_attempt(uuid), public.archive_assessment(uuid) to authenticated;
commit;
