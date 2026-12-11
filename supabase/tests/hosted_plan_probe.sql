-- Hosted Milestone 5B probe: study plan isolation between two accounts and for signed-out users.
-- Paste into the Supabase SQL Editor as one query after replacing the two email placeholders with two different
-- existing accounts (A: an account that has topics, for example your own; B: any other account, such as a test
-- account). It adds one synthetic planned session for A, tries to read and change it as A, as B and as a signed-out
-- user with their ordinary permissions, then rolls everything back: nothing is saved, even if a check fails.
-- Expected: every row's actual equals expected. Nothing here calls the AI service.
create temp table if not exists probe_results (n serial, check_name text, expected text, actual text);
truncate probe_results;

do $$
declare
  a uuid := (select id from auth.users where email = 'ACCOUNT_A_EMAIL');
  b uuid := (select id from auth.users where email = 'ACCOUNT_B_EMAIL');
  topic record; probe uuid; r text[] := '{}'; v text; today date;
begin
  if a is null or b is null or a = b then raise exception 'Set both email placeholders to two different existing accounts.'; end if;
  select id, subject_id into topic from public.topics where owner_id = a order by created_at limit 1;
  if topic.id is null then raise exception 'Account A needs at least one topic.'; end if;
  today := (now() at time zone coalesce((select timezone from public.profiles where owner_id = a), 'UTC'))::date;

  begin
    -- A synthetic session for A, 30 days ahead so it cannot clash with A's real plan. Rolled back below.
    insert into public.planned_sessions (owner_id, subject_id, topic_id, scheduled_date, minutes, activities, reason, plan_revision)
      values (a, topic.subject_id, topic.id, today + 30, 25, '{quiz}', 'Security probe (rolled back).', 0) returning id into probe;

    -- Account A, ordinary signed-in permissions.
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    r := r || array['A reads its own synthetic session', '1', (select count(*)::text from public.planned_sessions where id = probe)];
    begin update public.planned_sessions set status = 'completed' where id = probe; v := 'update allowed';
    exception when insufficient_privilege then v := 'denied'; end;
    r := r || array['A marks its own session complete directly', 'denied', v];
    execute 'reset role';

    -- Account B against A's session and topics.
    perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    r := r || array['B reads A''s planned sessions', '0', (select count(*)::text from public.planned_sessions where owner_id = a)];
    r := r || array['B reads A''s study plan', '0', (select count(*)::text from public.study_plans where owner_id = a)];
    begin perform public.move_planned_session(probe, today + 1); v := 'moved';
    exception when no_data_found then v := 'refused'; end;
    r := r || array['B moves A''s session', 'refused', v];
    begin perform public.skip_planned_session(probe); v := 'skipped';
    exception when no_data_found then v := 'refused'; end;
    r := r || array['B skips A''s session', 'refused', v];
    begin update public.planned_sessions set status = 'completed' where id = probe; v := 'update allowed';
    exception when insufficient_privilege then v := 'denied'; end;
    r := r || array['B completes A''s session directly', 'denied', v];
    begin delete from public.planned_sessions where id = probe; v := 'delete allowed';
    exception when insufficient_privilege then v := 'denied'; end;
    r := r || array['B deletes A''s session directly', 'denied', v];
    begin
      perform public.save_study_plan(coalesce((select revision from public.study_plans where owner_id = b), 0), repeat('0', 64), '{}', '{}',
        (now() at time zone coalesce((select timezone from public.profiles where owner_id = b), 'UTC'))::date,
        (now() at time zone coalesce((select timezone from public.profiles where owner_id = b), 'UTC'))::date + 6,
        jsonb_build_array(jsonb_build_object('subject', topic.subject_id, 'topic', topic.id, 'date', (now() at time zone 'UTC')::date + 2, 'minutes', 25, 'activities', jsonb_build_array('quiz'), 'reason', 'probe')));
      v := 'planned';
    exception when foreign_key_violation then v := 'refused'; when others then v := 'refused (' || sqlstate || ')'; end;
    r := r || array['B plans a session on A''s topic', 'refused', v];
    perform public.sync_study_plan();
    execute 'reset role';
    r := r || array['A''s session unchanged after B''s attempts', today + 30 || ' · planned',
      (select scheduled_date || ' · ' || status from public.planned_sessions where id = probe)];

    -- Signed-out (anonymous) user.
    perform set_config('request.jwt.claims', '', true);
    execute 'set local role anon';
    begin perform count(*) from public.planned_sessions; v := 'read allowed';
    exception when insufficient_privilege then v := 'denied'; end;
    r := r || array['Signed-out user reads planned sessions', 'denied', v];
    begin perform public.sync_study_plan(); v := 'called';
    exception when insufficient_privilege then v := 'denied'; end;
    r := r || array['Signed-out user calls sync_study_plan', 'denied', v];
    begin perform public.move_planned_session(probe, today + 1); v := 'called';
    exception when insufficient_privilege then v := 'denied'; end;
    r := r || array['Signed-out user moves a session', 'denied', v];
    execute 'reset role';
    raise exception using errcode = 'P0001', message = 'probe_rollback';
  exception when raise_exception then
    if sqlerrm <> 'probe_rollback' then raise; end if;
  end;
  r := r || array['Synthetic session removed by rollback', '0', (select count(*)::text from public.planned_sessions where reason = 'Security probe (rolled back).')];

  for i in 1 .. array_length(r, 1) / 3 loop
    insert into probe_results(check_name, expected, actual) values (r[i*3-2], r[i*3-1], r[i*3]);
  end loop;
end $$;

select check_name, expected, actual, case when expected = actual then 'PASS' else 'FAIL' end as result from probe_results order by n;
