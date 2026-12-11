\set ON_ERROR_STOP on
-- Disposable database only. Apply after 20261216000100_study_plan.sql. Rolls back; identities are synthetic.
begin;
insert into auth.users (id) values ('e1000000-0000-4000-8000-000000000005'), ('f1000000-0000-4000-8000-000000000006');
do $$
begin
  if not (select relrowsecurity from pg_class where oid = 'public.planned_sessions'::regclass)
     or not (select relrowsecurity from pg_class where oid = 'public.study_plans'::regclass) then raise exception 'RLS disabled'; end if;
  if has_table_privilege('authenticated', 'public.planned_sessions', 'INSERT,UPDATE,DELETE')
     or has_table_privilege('authenticated', 'public.study_plans', 'INSERT,UPDATE,DELETE')
     or has_table_privilege('anon', 'public.planned_sessions', 'SELECT') then raise exception 'Direct plan writes allowed'; end if;
  if has_function_privilege('anon', 'public.save_study_plan(integer,text,jsonb,jsonb,date,date,jsonb,boolean)', 'EXECUTE')
     or has_function_privilege('authenticated', 'studyspace_private.sync_plan(uuid)', 'EXECUTE') then raise exception 'Plan functions exposed'; end if;
end $$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e1000000-0000-4000-8000-000000000005","role":"authenticated"}', true);
insert into public.profiles (display_name, timezone) values ('Planner A', 'UTC');
insert into public.subjects (name, colour) values ('Planner biology', 'mint');
insert into public.topics (subject_id, title) select id, 'Cells' from public.subjects where name = 'Planner biology';
insert into public.topics (subject_id, title) select id, 'Respiration' from public.subjects where name = 'Planner biology';
select set_config('fx.s', (select id::text from public.subjects where name = 'Planner biology'), true);
select set_config('fx.t1', (select id::text from public.topics where title = 'Cells'), true);
select set_config('fx.t2', (select id::text from public.topics where title = 'Respiration'), true);

do $$
declare s uuid := current_setting('fx.s')::uuid; t1 uuid := current_setting('fx.t1')::uuid; t2 uuid := current_setting('fx.t2')::uuid;
  today date := (now() at time zone 'UTC')::date; plan jsonb; r integer; n integer;
begin
  plan := jsonb_build_array(
    jsonb_build_object('subject', s, 'topic', t1, 'date', today, 'minutes', 25, 'activities', jsonb_build_array('notes','quiz'), 'reason', 'Start with an introduction.', 'detail', ''),
    jsonb_build_object('subject', s, 'topic', t2, 'date', today + 1, 'minutes', 25, 'activities', jsonb_build_array('flashcards'), 'reason', 'Due for review.', 'detail', ''),
    jsonb_build_object('subject', s, 'topic', t1, 'date', today, 'minutes', 25, 'activities', jsonb_build_array('notes'), 'reason', 'Duplicate of the first.', 'detail', ''));
  r := public.save_study_plan(0, repeat('a', 64), '{}', '{}', today, today + 6, plan);
  if r <> 1 or (select count(*) from public.planned_sessions) <> 2 then raise exception 'Initial plan: revision %, % sessions', r, (select count(*) from public.planned_sessions); end if;
  -- The same inputs again (a page refresh) change nothing; a stale revision is refused.
  if public.save_study_plan(1, repeat('a', 64), '{}', '{}', today, today + 6, plan) <> 1 or (select count(*) from public.planned_sessions) <> 2 then raise exception 'Refresh duplicated the plan'; end if;
  begin perform public.save_study_plan(0, repeat('b', 64), '{}', '{}', today, today + 6, plan); raise exception 'Stale revision accepted';
  exception when serialization_failure then null; end;
  -- The plan must start on the student's today and stay within two weeks.
  begin perform public.save_study_plan(1, repeat('b', 64), '{}', '{}', today + 1, today + 6, plan); raise exception 'Shifted start accepted';
  exception when invalid_parameter_value then null; end;
  -- Activities and topics are validated by the table.
  begin perform public.save_study_plan(1, repeat('c', 64), '{}', '{}', today, today + 6, jsonb_build_array(jsonb_build_object('subject', s, 'topic', t1, 'date', today + 2, 'minutes', 25, 'activities', jsonb_build_array('marking'), 'reason', 'x')));
    raise exception 'Unknown activity accepted'; exception when check_violation then null; end;

  -- Opening a session writes nothing: status only follows evidence.
  perform public.sync_study_plan();
  if exists (select 1 from public.planned_sessions where status <> 'planned') then raise exception 'Status changed without evidence'; end if;
  perform set_config('fx.today', today::text, true);
end $$;

-- Evidence recorded by the existing study tools (inserted directly here as the administrator).
reset role;
do $$
declare u uuid := 'e1000000-0000-4000-8000-000000000005'; s uuid := current_setting('fx.s')::uuid; t1 uuid := current_setting('fx.t1')::uuid;
  res uuid; ver uuid; quiz uuid; qv uuid;
begin
  insert into public.resources (owner_id, subject_id, topic_id, kind, title) values (u, s, t1, 'notes', 'Cells notes') returning id into res;
  insert into public.resource_versions (owner_id, subject_id, resource_id, version, origin, body) values (u, s, res, 1, 'edited', 'Cells.') returning id into ver;
  insert into public.resource_sessions (owner_id, subject_id, topic_id, resource_id, version_id, kind, completed_at) values (u, s, t1, res, ver, 'notes', now() + interval '1 minute');
  insert into public.assessments (owner_id, subject_id, kind, title) values (u, s, 'quiz', 'Cells quiz') returning id into quiz;
  insert into public.assessment_versions (owner_id, subject_id, assessment_id, version, origin) values (u, s, quiz, 1, 'edited') returning id into qv;
  insert into public.assessment_topics (owner_id, subject_id, assessment_id, topic_id) values (u, s, quiz, t1);
  perform set_config('fx.quiz', quiz::text, true);
  perform set_config('fx.qv', qv::text, true);
end $$;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e1000000-0000-4000-8000-000000000005","role":"authenticated"}', true);
do $$
begin
  perform public.sync_study_plan();
  if (select status || ':' || array_to_string(done, ',') from public.planned_sessions where topic_id = current_setting('fx.t1')::uuid) <> 'in_progress:notes' then
    raise exception 'Notes evidence not recorded: %', (select status || ':' || array_to_string(done, ',') from public.planned_sessions where topic_id = current_setting('fx.t1')::uuid);
  end if;
end $$;
reset role;
insert into public.assessment_attempts (owner_id, subject_id, assessment_id, version_id, mode, submitted_at)
  values ('e1000000-0000-4000-8000-000000000005', current_setting('fx.s')::uuid, current_setting('fx.quiz')::uuid, current_setting('fx.qv')::uuid, 'practice', now() + interval '2 minutes');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e1000000-0000-4000-8000-000000000005","role":"authenticated"}', true);
do $$
declare today date := current_setting('fx.today')::date; s uuid := current_setting('fx.s')::uuid; t1 uuid := current_setting('fx.t1')::uuid; t2 uuid := current_setting('fx.t2')::uuid; id2 uuid;
begin
  perform public.sync_study_plan();
  if (select status from public.planned_sessions where topic_id = t1) <> 'completed' then raise exception 'Quiz evidence did not complete the session'; end if;
  -- Syncing again does not change a completed session (no duplicate completion).
  perform public.sync_study_plan();
  if (select count(*) from public.planned_sessions where topic_id = t1) <> 1 then raise exception 'Duplicate completion'; end if;

  -- Moving pins a session; replanning keeps completed and pinned sessions and replaces the rest.
  select id into id2 from public.planned_sessions where topic_id = t2;
  perform public.move_planned_session(id2, today + 3);
  begin perform public.move_planned_session(id2, today - 1); raise exception 'Moved into the past';
  exception when invalid_parameter_value then null; end;
  perform public.save_study_plan(1, repeat('d', 64), '{}', '{}', today, today + 6,
    jsonb_build_array(jsonb_build_object('subject', s, 'topic', t2, 'date', today + 4, 'minutes', 20, 'activities', jsonb_build_array('quiz'), 'reason', 'New evidence.', 'detail', '')));
  if (select count(*) from public.planned_sessions where topic_id = t1 and status = 'completed') <> 1
     or (select count(*) from public.planned_sessions where id = id2 and pinned and scheduled_date = today + 3) <> 1
     or (select count(*) from public.planned_sessions where topic_id = t2 and scheduled_date = today + 4) <> 1 then raise exception 'Replanning lost sessions'; end if;
  perform public.skip_planned_session(id2);
  if (select status from public.planned_sessions where id = id2) <> 'skipped' then raise exception 'Skip failed'; end if;
  begin perform public.skip_planned_session((select id from public.planned_sessions where topic_id = t1)); raise exception 'Completed session skipped';
  exception when no_data_found then null; end;
  perform set_config('fx.session', id2::text, true);
end $$;

-- A past planned session with no evidence becomes missed.
reset role;
insert into public.planned_sessions (owner_id, subject_id, topic_id, scheduled_date, minutes, activities, reason, plan_revision, created_at)
  values ('e1000000-0000-4000-8000-000000000005', current_setting('fx.s')::uuid, current_setting('fx.t2')::uuid, current_setting('fx.today')::date - 2, 25, '{flashcards}', 'Old.', 1, now() - interval '3 days');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e1000000-0000-4000-8000-000000000005","role":"authenticated"}', true);
do $$
begin
  perform public.sync_study_plan();
  if (select status from public.planned_sessions where scheduled_date = current_setting('fx.today')::date - 2) <> 'missed' then raise exception 'Past session not missed'; end if;
end $$;

-- Another account sees nothing and can change nothing.
select set_config('request.jwt.claims', '{"sub":"f1000000-0000-4000-8000-000000000006","role":"authenticated"}', true);
do $$
declare today date := (now() at time zone 'UTC')::date;
begin
  if exists (select 1 from public.planned_sessions) or exists (select 1 from public.study_plans) then raise exception 'Cross-account plan visible'; end if;
  begin perform public.move_planned_session(current_setting('fx.session')::uuid, today + 1); raise exception 'Cross-account move';
  exception when no_data_found then null; end;
  begin perform public.skip_planned_session(current_setting('fx.session')::uuid); raise exception 'Cross-account skip';
  exception when no_data_found then null; end;
  -- Another student's topics cannot be planned.
  begin
    perform public.save_study_plan(0, repeat('e', 64), '{}', '{}', today, today + 6, jsonb_build_array(jsonb_build_object('subject', current_setting('fx.s'), 'topic', current_setting('fx.t1'), 'date', today, 'minutes', 25, 'activities', jsonb_build_array('quiz'), 'reason', 'x')));
    raise exception 'Cross-account topic planned';
  exception when foreign_key_violation then null; end;
end $$;
rollback;
\echo study plan checks passed
