-- PROPOSED. Run on hosted Supabase only after the owner explicitly approves.
-- Replace the two placeholders with UUIDs of two dedicated test accounts.
-- Run the entire script in one SQL Editor query, including the final ROLLBACK.
-- All update/delete targets are IDs created by this transaction.
begin;
set local statement_timeout = '20s';
set local lock_timeout = '3s';
select set_config('studyspace.verify.account_a', 'REPLACE_WITH_ACCOUNT_A_UUID', true);
select set_config('studyspace.verify.account_b', 'REPLACE_WITH_ACCOUNT_B_UUID', true);
set local role authenticated;
set local row_security = on;

do $$
declare
  accounts uuid[] := array[
    current_setting('studyspace.verify.account_a')::uuid,
    current_setting('studyspace.verify.account_b')::uuid
  ];
  subjects uuid[] := array[]::uuid[];
  exam_ids uuid[] := array[]::uuid[];
  topics uuid[] := array[]::uuid[];
  other_topic uuid;
  own_subject uuid;
  own_exam uuid;
  own_topic uuid;
  i integer;
  other integer;
  affected integer;
begin
  if accounts[1] = accounts[2] then raise exception 'Use two distinct test accounts'; end if;
  if current_user <> 'authenticated'
    or not row_security_active('public.subjects'::regclass)
    or not row_security_active('public.exams'::regclass)
    or not row_security_active('public.topics'::regclass)
    or not row_security_active('public.topic_edges'::regclass) then
    raise exception 'Authenticated RLS context is not active';
  end if;

  for i in 1..2 loop
    perform set_config('request.jwt.claim.sub', accounts[i]::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', accounts[i], 'role', 'authenticated')::text, true);
    if auth.uid() is distinct from accounts[i] then raise exception 'Wrong Auth identity'; end if;

    insert into public.subjects(name, colour)
      values ('2C rollback ' || gen_random_uuid()::text, 'blue') returning id into own_subject;
    insert into public.exams(subject_id, title, exam_date)
      values (own_subject, 'Rollback exam', current_date + 7) returning id into own_exam;
    insert into public.topics(subject_id, title)
      values (own_subject, 'Rollback topic') returning id into own_topic;
    insert into public.topics(subject_id, title)
      values (own_subject, 'Rollback topic 2') returning id into other_topic;
    insert into public.topic_edges(subject_id, source_id, target_id, kind)
      values (own_subject, own_topic, other_topic, 'related');
    subjects := array_append(subjects, own_subject);
    exam_ids := array_append(exam_ids, own_exam);
    topics := array_append(topics, own_topic);
  end loop;

  for i in 1..2 loop
    other := 3 - i;
    perform set_config('request.jwt.claim.sub', accounts[i]::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', accounts[i], 'role', 'authenticated')::text, true);
    if auth.uid() is distinct from accounts[i] then raise exception 'Wrong Auth identity'; end if;

    -- Same table, same role, and the same writable columns as the foreign probes.
    update public.exams set title = 'Own update' where id = exam_ids[i];
    get diagnostics affected = row_count;
    if affected <> 1 then raise exception 'Own update positive control failed'; end if;

    update public.exams set title = 'Unexpected foreign update' where id = exam_ids[other];
    get diagnostics affected = row_count;
    if affected <> 0 then raise exception 'Foreign exam update was allowed'; end if;

    delete from public.exams where id = exam_ids[other];
    get diagnostics affected = row_count;
    if affected <> 0 then raise exception 'Foreign exam delete was allowed'; end if;

    begin
      insert into public.subjects(owner_id, name, colour)
        values (accounts[other], '2C spoof ' || gen_random_uuid()::text, 'blue');
      raise exception 'Explicit foreign owner insert was allowed';
    exception when insufficient_privilege then null;
    end;

    begin
      insert into public.exams(subject_id, title, exam_date)
        values (subjects[other], 'Unexpected foreign reference', current_date + 7);
      raise exception 'Foreign subject reference was allowed';
    exception when foreign_key_violation or insufficient_privilege then null;
    end;

    begin
      insert into public.topic_edges(subject_id, source_id, target_id, kind)
        values (subjects[i], topics[i], topics[other], 'related');
      raise exception 'Foreign topic endpoint was allowed';
    exception when foreign_key_violation or insufficient_privilege then null;
    end;
  end loop;

  for i in 1..2 loop
    perform set_config('request.jwt.claim.sub', accounts[i]::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', accounts[i], 'role', 'authenticated')::text, true);
    if auth.uid() is distinct from accounts[i] then raise exception 'Wrong Auth identity'; end if;
    delete from public.exams where id = exam_ids[i] and title = 'Own update';
    get diagnostics affected = row_count;
    if affected <> 1 then raise exception 'Own delete positive control failed or a previous mutation changed the exam'; end if;
  end loop;
end
$$;

rollback;
select 'Write protections and positive controls passed; test data rolled back.' as result;
