\set ON_ERROR_STOP on
-- Disposable database only. Checks the existing topic_edges rules that knowledge-map editing relies on
-- (no migration is needed for editing). The transaction is rolled back; identities are synthetic.
begin;
insert into auth.users (id) values ('c1000000-0000-4000-8000-000000000003'), ('d1000000-0000-4000-8000-000000000004');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
do $$
declare s uuid; other uuid; t1 uuid; t2 uuid; t3 uuid; x uuid; e uuid;
begin
  insert into public.subjects (name, colour) values ('Biology', 'mint') returning id into s;
  insert into public.subjects (name, colour) values ('Chemistry', 'blue') returning id into other;
  insert into public.topics (subject_id, title) values (s, 'Cells') returning id into t1;
  insert into public.topics (subject_id, title) values (s, 'Respiration') returning id into t2;
  insert into public.topics (subject_id, title) values (s, 'DNA') returning id into t3;
  insert into public.topics (subject_id, title) values (other, 'Atoms') returning id into x;
  insert into public.topic_edges (subject_id, source_id, target_id, kind) values (s, t1, t2, 'prerequisite') returning id into e;

  -- Reversing a prerequisite: remove, then add the reverse.
  delete from public.topic_edges where id = e;
  insert into public.topic_edges (subject_id, source_id, target_id, kind) values (s, t2, t1, 'prerequisite');
  if (select count(*) from public.topics where subject_id = s) <> 3 then raise exception 'Removing a relationship removed a topic'; end if;

  -- Two additions in one statement that together form a cycle are refused.
  begin
    insert into public.topic_edges (subject_id, source_id, target_id, kind) values (s, t1, t3, 'prerequisite'), (s, t3, t2, 'prerequisite');
    raise exception 'Cycle within one insert accepted';
  exception when check_violation then null;
  end;
  if exists (select 1 from public.topic_edges where source_id = t1 and target_id = t3) then raise exception 'Partial insert kept'; end if;

  -- Duplicates (including a reversed related pair), self-links and cross-subject links are refused.
  insert into public.topic_edges (subject_id, source_id, target_id, kind) values (s, t1, t3, 'related');
  begin insert into public.topic_edges (subject_id, source_id, target_id, kind) values (s, t3, t1, 'related'); raise exception 'Duplicate related accepted';
  exception when unique_violation then null; end;
  begin insert into public.topic_edges (subject_id, source_id, target_id, kind) values (s, t1, t1, 'related'); raise exception 'Self-link accepted';
  exception when check_violation then null; end;
  begin insert into public.topic_edges (subject_id, source_id, target_id, kind) values (s, t1, x, 'related'); raise exception 'Cross-subject link accepted';
  exception when foreign_key_violation then null; end;
  -- Relationships cannot be updated in place; an edit is always a removal plus an addition.
  begin update public.topic_edges set kind = 'related' where subject_id = s; raise exception 'Edge update allowed';
  exception when insufficient_privilege then null; end;
  perform set_config('studyspace_test.edge_subject', s::text, true);
  perform set_config('studyspace_test.edge_topic', t1::text, true);
  perform set_config('studyspace_test.edge_other', t3::text, true);
end $$;

-- Another account can neither see, remove nor add relationships on these topics.
select set_config('request.jwt.claims', '{"sub":"d1000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
do $$
declare s uuid := current_setting('studyspace_test.edge_subject')::uuid; t uuid := current_setting('studyspace_test.edge_topic')::uuid;
  t3 uuid := current_setting('studyspace_test.edge_other')::uuid; n integer;
begin
  if exists (select 1 from public.topic_edges where subject_id = s) then raise exception 'Cross-account relationships visible'; end if;
  delete from public.topic_edges where subject_id = s;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'Cross-account delete'; end if;
  begin
    insert into public.topic_edges (subject_id, source_id, target_id, kind) values (s, t, t3, 'prerequisite');
    raise exception 'Cross-account insert accepted';
  exception when others then if sqlerrm like 'Cross-account%' then raise; end if;
  end;
end $$;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
do $$
begin
  if (select count(*) from public.topic_edges where subject_id = current_setting('studyspace_test.edge_subject')::uuid) <> 2 then raise exception 'Owner relationships changed by another account'; end if;
end $$;
rollback;
\echo relationship editing checks passed
