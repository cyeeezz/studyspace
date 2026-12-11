-- Hosted Milestone 4C probe: written-answer marking functions and stored marks.
-- Paste into Supabase SQL Editor as one query, after replacing the two email placeholders. Every probe runs inside a
-- block that is rolled back at the end, so nothing is changed even if a check fails. Nothing here calls the AI service.
create temp table if not exists probe_results (n serial, check_name text, expected text, actual text);
truncate probe_results;

do $$
declare
  a uuid := (select id from auth.users where email = 'ACCOUNT_A_EMAIL');
  b uuid := (select id from auth.users where email = 'ACCOUNT_B_EMAIL');
  att uuid; ans uuid; run uuid; r text[] := '{}'; v text;
begin
  if a is null or b is null or a = b then raise exception 'Set both email placeholders to two different existing accounts.'; end if;
  select id into att from public.assessment_attempts where owner_id = a and submitted_at is not null order by started_at limit 1;
  select id into ans from public.assessment_answers where attempt_id = att order by id limit 1;
  select id into run from public.resource_generation_runs where owner_id = a and kind = 'marking' order by created_at limit 1;

  -- Inventory and integrity of stored marking (read-only).
  foreach v in array array['mark_written_by_rule(uuid)', 'reserve_written_marking(uuid,uuid[],text,uuid[])', 'finish_written_marking(uuid,uuid,jsonb,jsonb,text)'] loop
    r := r || array['anon can execute ' || split_part(v, '(', 1), 'false', has_function_privilege('anon', 'public.' || v, 'execute')::text];
  end loop;
  r := r || array['Write grants to anon/authenticated on assessment_answers', 'none',
    (select coalesce(string_agg(grantee || ' ' || privilege_type, ', '), 'none') from information_schema.role_table_grants
      where table_schema = 'public' and table_name = 'assessment_answers' and grantee in ('anon','authenticated','PUBLIC') and privilege_type <> 'SELECT')];
  r := r || array['AI-marked answers whose marks differ from their criteria total', '0',
    (select count(*)::text from public.assessment_answers where marked_by = 'ai'
      and marks <> (select coalesce(sum((c->>'awarded')::numeric), -1) from jsonb_array_elements(criteria) c))];
  r := r || array['Marked answers above their maximum marks', '0', (select count(*)::text from public.assessment_answers where marks > max_marks)];
  r := r || array['Marking runs storing answer text', '0',
    (select count(*)::text from public.resource_generation_runs where kind = 'marking' and (draft ? 'results' or draft::text like '%response%'))];
  r := r || array['A has marking runs', '> 0', (select count(*)::text from public.resource_generation_runs where owner_id = a and kind = 'marking')];

  begin
    -- The owner cannot write marks directly; marks change only through the marking functions.
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    begin update public.assessment_answers set marks = max_marks, status = 'marked' where id = ans; v := 'update allowed';
    exception when insufficient_privilege then v := 'denied'; end;
    r := r || array['A updates own marks directly', 'denied', v];
    execute 'reset role';

    -- Account B against A's attempt, answers and marking run.
    perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    r := r || array['B reads A''s answers', '0', (select count(*)::text from public.assessment_answers where owner_id = a)];
    r := r || array['B mark_written_by_rule on A''s attempt', 'null', coalesce(public.mark_written_by_rule(att)::text, 'null')];
    r := r || array['B reserve_written_marking on A''s attempt', 'missing',
      public.reserve_written_marking(att, array[ans], repeat('0', 64), '{}'::uuid[])->>'state'];
    r := r || array['B finish_written_marking on A''s run', 'null',
      coalesce(public.finish_written_marking(run, gen_random_uuid(), '[]'::jsonb, null, null)::text, 'null')];
    begin update public.assessment_answers set marks = 0 where id = ans; v := 'update allowed';
    exception when insufficient_privilege then v := 'denied'; end;
    r := r || array['B updates A''s marks directly', 'denied', v];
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
