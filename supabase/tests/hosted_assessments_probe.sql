-- Hosted Milestone 4B probe: read-only inventory plus Account B's denial against Account A's assessments.
-- Paste into Supabase SQL Editor as one query, after replacing the two email placeholders. Every probe runs inside a
-- block that is rolled back at the end, so nothing is changed even if a check fails. Nothing here calls the AI service.
create temp table if not exists probe_results (n serial, check_name text, expected text, actual text);
truncate probe_results;

do $$
declare
  a uuid := (select id from auth.users where email = 'ACCOUNT_A_EMAIL');
  b uuid := (select id from auth.users where email = 'ACCOUNT_B_EMAIL');
  sub uuid; asmt uuid; att uuid; q uuid; topic uuid; chunk uuid;
  r text[] := '{}'; v text; t text;
  tables text[] := array['assessments','assessment_versions','assessment_topics','assessment_questions','assessment_citations',
    'assessment_attempts','assessment_answers','assessment_events'];
begin
  if a is null or b is null or a = b then raise exception 'Set both email placeholders to two different existing accounts.'; end if;
  select id, subject_id into asmt, sub from public.assessments where owner_id = a order by created_at limit 1;
  select id into att from public.assessment_attempts where owner_id = a order by started_at limit 1;
  select id into q from public.assessment_questions where owner_id = a limit 1;
  select topic_id into topic from public.assessment_topics where assessment_id = asmt limit 1;
  select id into chunk from public.document_chunks where owner_id = a and subject_id = sub limit 1;

  -- Inventory (read-only).
  foreach t in array tables || array['assessment_answer_keys'] loop
    r := r || array['RLS enabled: ' || t, 'true', (select relrowsecurity::text from pg_class where oid = ('public.' || t)::regclass)];
    r := r || array['Write grants to anon/authenticated on ' || t, 'none',
      (select coalesce(string_agg(grantee || ' ' || privilege_type, ', '), 'none') from information_schema.role_table_grants
        where table_schema = 'public' and table_name = t and grantee in ('anon','authenticated','PUBLIC') and privilege_type <> 'SELECT')];
  end loop;
  r := r || array['Client read grant on assessment_answer_keys', 'none',
    (select coalesce(string_agg(grantee, ', '), 'none') from information_schema.role_table_grants
      where table_schema = 'public' and table_name = 'assessment_answer_keys' and grantee in ('anon','authenticated','PUBLIC'))];
  r := r || array['Policies on assessment_answer_keys', 'none',
    (select coalesce(string_agg(policyname, ', '), 'none') from pg_policies where schemaname = 'public' and tablename = 'assessment_answer_keys')];
  r := r || array['anon can execute submit_assessment_attempt', 'false', has_function_privilege('anon', 'public.submit_assessment_attempt(uuid,jsonb)', 'execute')::text];
  r := r || array['anon can execute reserve_assessment_generation', 'false', has_function_privilege('anon', 'public.reserve_assessment_generation(uuid,text,uuid[],text,uuid[],jsonb,boolean)', 'execute')::text];
  r := r || array['Assessment runs storing answer keys', '0',
    (select count(*)::text from public.resource_generation_runs where kind in ('quiz','diagnostic') and draft::text like '%"correct"%')];

  begin
    -- Positive control: Account A sees its own rows but not the answer keys table.
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    r := r || array['A reads own assessments', '> 0', (select count(*)::text from public.assessments)];
    r := r || array['A reads own questions', '> 0', (select count(*)::text from public.assessment_questions)];
    r := r || array['A reads own attempts', '> 0', (select count(*)::text from public.assessment_attempts)];
    begin perform 1 from public.assessment_answer_keys; v := 'readable'; exception when insufficient_privilege then v := 'denied'; end;
    r := r || array['A reads answer keys directly', 'denied', v];
    execute 'reset role';

    -- Account B against A's rows.
    perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    foreach t in array tables loop
      execute format('select count(*)::text from public.%I where owner_id = $1', t) into v using a;
      r := r || array['B reads A''s ' || t, '0', v];
    end loop;
    begin perform 1 from public.assessment_answer_keys; v := 'readable'; exception when insufficient_privilege then v := 'denied'; end;
    r := r || array['B reads answer keys directly', 'denied', v];
    begin
      insert into public.assessment_answers(owner_id, subject_id, attempt_id, question_id, part, max_marks) values (a, sub, att, q, 'main', 1);
      v := 'insert allowed';
    exception when insufficient_privilege then v := 'denied'; end;
    r := r || array['B inserts an answer directly', 'denied', v];
    begin
      update public.assessment_answers set marks = 99 where attempt_id = att; v := 'update allowed';
    exception when insufficient_privilege then v := 'denied'; end;
    r := r || array['B updates A''s marks directly', 'denied', v];
    r := r || array['B start_assessment_attempt on A''s assessment', 'null', coalesce(public.start_assessment_attempt(asmt)::text, 'null')];
    r := r || array['B save_assessment_responses on A''s attempt', 'false', public.save_assessment_responses(att, jsonb_build_object(q::text, jsonb_build_object('main', 'a')))::text];
    r := r || array['B check_assessment_question on A''s attempt', 'false', public.check_assessment_question(att, q, '{}'::jsonb)::text];
    r := r || array['B submit_assessment_attempt on A''s attempt', 'null', coalesce(public.submit_assessment_attempt(att, null)::text, 'null')];
    r := r || array['B review_assessment_attempt on A''s attempt', 'null', coalesce(public.review_assessment_attempt(att)::text, 'null')];
    r := r || array['B archive_assessment on A''s assessment', 'null', coalesce(public.archive_assessment(asmt)::text, 'null')];
    r := r || array['B reserve_assessment_generation in A''s subject', 'missing',
      public.reserve_assessment_generation(sub, 'quiz', array[topic], repeat('0', 64), array[chunk], '{}'::jsonb, true)->>'state'];
    execute 'reset role';
    raise exception using errcode = 'P0001', message = 'probe_rollback';
  exception when raise_exception then
    if sqlerrm <> 'probe_rollback' then raise; end if;
  end;

  for i in 1 .. array_length(r, 1) / 3 loop
    insert into probe_results(check_name, expected, actual) values (r[i*3-2], r[i*3-1], r[i*3]);
  end loop;
end $$;

select check_name, expected, actual from probe_results order by n;
