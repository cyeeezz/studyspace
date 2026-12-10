-- Run with psql as database administrator on an isolated development database.
-- This transaction leaves no data behind. Its identities are synthetic.
begin;
do $$
declare name text;
begin
  foreach name in array array['profiles','study_preferences','subjects','exams','topics','topic_edges'] loop
    if not exists (select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='public' and c.relname=name and c.relrowsecurity) then
      raise exception 'RLS is disabled on %', name;
    end if;
    if has_any_column_privilege('anon', 'public.' || name, 'SELECT,INSERT,UPDATE')
      or has_table_privilege('anon', 'public.' || name, 'DELETE,TRUNCATE') then
      raise exception 'Anonymous privileges on %', name;
    end if;
  end loop;
  if has_schema_privilege('authenticated','studyspace_private','USAGE')
     or has_function_privilege('authenticated','studyspace_private.validate_graph()','EXECUTE')
     or has_function_privilege('anon','studyspace_private.touch_updated_at()','EXECUTE') then
    raise exception 'Private trigger functionality is callable';
  end if;
end $$;
insert into auth.users (id) values ('a1000000-0000-4000-8000-000000000001'), ('b1000000-0000-4000-8000-000000000002');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
insert into public.profiles (display_name, timezone) values ('Learner A', 'Asia/Kuala_Lumpur');
insert into public.profiles default values on conflict (owner_id) do nothing;
insert into public.study_preferences (weekday_minutes, weekly_limit) values ('{0,25,0,30,0,0,0}',55);
insert into public.subjects (name, colour) values ('Mathematics','blue'), ('Physics','mint');

do $$
declare a uuid; b uuid; t1 uuid; t2 uuid; t3 uuid;
begin
  if (select count(*) from public.subjects) <> 2 or
     (select display_name from public.profiles) <> 'Learner A' then raise exception 'Own reads or idempotent profile failed'; end if;
  select id into a from public.subjects where name='Mathematics';
  select id into b from public.subjects where name='Physics';
  insert into public.exams(subject_id,title,exam_date) values (a,'Paper 1','2027-01-05'),(a,'Paper 2','2027-01-12');
  insert into public.topics(subject_id,title) values(a,'A') returning id into t1;
  insert into public.topics(subject_id,title,parent_id) values(a,'B',t1) returning id into t2;
  insert into public.topics(subject_id,title) values(b,'C') returning id into t3;
  update public.topics set position_x=12, position_y=-24 where id=t1;
  if not exists (select 1 from public.topics where id=t1 and position_x=12 and position_y=-24) then raise exception 'Position write failed'; end if;
  insert into public.topic_edges(subject_id,source_id,target_id,kind) values(a,t1,t2,'prerequisite'),(a,t1,t2,'related');
  begin
    insert into public.topic_edges(subject_id,source_id,target_id,kind) values(a,t2,t1,'prerequisite');
    raise exception 'Prerequisite cycle accepted';
  exception when check_violation then null; end;
  begin
    insert into public.topic_edges(subject_id,source_id,target_id,kind) values(a,t2,t1,'related');
    raise exception 'Reverse related duplicate accepted';
  exception when unique_violation then null; end;
  begin
    insert into public.topic_edges(subject_id,source_id,target_id,kind) values(a,t1,t3,'related');
    raise exception 'Cross-subject edge accepted';
  exception when foreign_key_violation then null; end;
  begin
    update public.topics set parent_id=t2 where id=t1;
    raise exception 'Parent cycle accepted';
  exception when check_violation then null; end;
  begin
    update public.study_preferences set weekday_minutes='{}';
    raise exception 'Empty availability accepted';
  exception when check_violation then null; end;
  perform set_config('studyspace_test.subject',a::text,true);
  perform set_config('studyspace_test.topic',t1::text,true);
end $$;

select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
insert into public.profiles (display_name) values ('Learner B');
insert into public.subjects (name,colour) values ('Mathematics','yellow');
do $$
declare a uuid := current_setting('studyspace_test.subject')::uuid;
declare t uuid := current_setting('studyspace_test.topic')::uuid;
declare b uuid; b_topic uuid; b_exam uuid; b_other_topic uuid;
begin
  select id into b from public.subjects;
  if b is null or b=a or (select count(*) from public.subjects)<>1 or
     (select display_name from public.profiles)<>'Learner B' or
     exists (select 1 from public.exams) or exists (select 1 from public.topics) or
     exists (select 1 from public.topic_edges) or exists (select 1 from public.study_preferences) then raise exception 'Cross-account record exposed'; end if;
  update public.profiles set timezone='Europe/London' where owner_id=auth.uid();
  if not found then raise exception 'Own profile update failed'; end if;
  insert into public.study_preferences (weekday_minutes,weekly_limit,session_minutes) values ('{0,37,60,0,0,0,0}',73,27);
  update public.study_preferences set session_minutes=29 where owner_id=auth.uid();
  if not found then raise exception 'Own study preference update failed'; end if;
  update public.subjects set colour='lavender' where id=b;
  if not found then raise exception 'Own subject colour update failed'; end if;
  insert into public.exams (subject_id,title,exam_date) values (b,'B exam','2027-02-02') returning id into b_exam;
  update public.exams set exam_date='2027-02-03' where id=b_exam;
  if not found then raise exception 'Own exam update failed'; end if;
  insert into public.topics (subject_id,title) values (b,'B topic') returning id into b_topic;
  insert into public.topics (subject_id,title) values (b,'B child') returning id into b_other_topic;
  update public.topics set title='B topic revised',position_x=30,position_y=20 where id=b_topic;
  if not found then raise exception 'Own topic update failed'; end if;
  insert into public.topic_edges (subject_id,source_id,target_id,kind) values (b,b_topic,b_other_topic,'related');
  begin
    insert into public.topic_edges(subject_id,source_id,target_id,kind) values(b,b_topic,t,'related');
    raise exception 'Cross-user edge accepted';
  exception when foreign_key_violation then null; end;
  begin
    insert into public.topics (subject_id,title) values (a,'Foreign topic');
    raise exception 'Cross-user subject accepted';
  exception when foreign_key_violation then null; end;
  perform set_config('studyspace_test.bsubject',b::text,true);
  perform set_config('studyspace_test.btopic',b_topic::text,true);
  perform set_config('studyspace_test.bexam',b_exam::text,true);
  update public.subjects set name='Unauthorised' where id=a;
  if found then raise exception 'Cross-account write allowed'; end if;
  delete from public.topics where id=t;
  if found then raise exception 'Cross-account delete allowed'; end if;
  begin
    insert into public.exams(subject_id,title,exam_date) values(a,'Invalid','2027-01-01');
    raise exception 'Cross-user foreign key accepted';
  exception when foreign_key_violation then null; end;
  begin
    insert into public.topics(subject_id,title,parent_id) values(b,'Invalid',t);
    raise exception 'Cross-user parent accepted';
  exception when foreign_key_violation then null; end;
  begin
    insert into public.profiles(owner_id) values ('a1000000-0000-4000-8000-000000000001');
    raise exception 'Ownership spoof accepted';
  exception when insufficient_privilege then null; end;
end $$;

select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
do $$
declare
  b uuid := current_setting('studyspace_test.bsubject')::uuid;
  b_topic uuid := current_setting('studyspace_test.btopic')::uuid;
  b_exam uuid := current_setting('studyspace_test.bexam')::uuid;
  b_owner uuid := 'b1000000-0000-4000-8000-000000000002';
  a uuid := current_setting('studyspace_test.subject')::uuid;
  a_topic uuid := current_setting('studyspace_test.topic')::uuid;
begin
  if exists (select 1 from public.profiles where owner_id=b_owner)
    or exists (select 1 from public.study_preferences where owner_id=b_owner)
    or exists (select 1 from public.subjects where id=b)
    or exists (select 1 from public.topics where id=b_topic)
    or exists (select 1 from public.exams where id=b_exam)
    or exists (select 1 from public.topic_edges where subject_id=b) then
    raise exception 'B data visible to A';
  end if;
  update public.profiles set display_name='Invalid edit' where owner_id=b_owner;
  if found then raise exception 'Foreign profile update allowed'; end if;
  update public.study_preferences set session_minutes=10 where owner_id=b_owner;
  if found then raise exception 'Foreign routine update allowed'; end if;
  update public.exams set title='Invalid edit' where id=b_exam;
  if found then raise exception 'Foreign exam update allowed'; end if;
  update public.topics set position_x=0,position_y=0 where id=b_topic;
  if found then raise exception 'Foreign layout update allowed'; end if;
  delete from public.exams where id=b_exam;
  if found then raise exception 'Foreign exam delete allowed'; end if;
  delete from public.topic_edges where subject_id=b;
  if found then raise exception 'Foreign edge delete allowed'; end if;
  begin
    update public.subjects set owner_id=b_owner where id=a;
    raise exception 'Owner reassignment allowed';
  exception when insufficient_privilege then null; end;
  begin
    delete from public.subjects where id=a;
    raise exception 'Subject delete granted despite archive-only policy';
  exception when insufficient_privilege then null; end;
  update public.subjects set archived_at=now() where id=a;
  if not found then raise exception 'Own subject archive failed'; end if;
  if not exists (select 1 from public.exams where subject_id=a) then
    raise exception 'Archiving removed related exam data';
  end if;
  delete from public.topics where id=a_topic;
  if not found or exists (select 1 from public.topic_edges where source_id=a_topic or target_id=a_topic)
    or exists (select 1 from public.topics where parent_id=a_topic) then
    raise exception 'Topic delete, edge cleanup or parent cleanup failed';
  end if;
end $$;

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}',true);
do $$
declare table_name text;
begin
  foreach table_name in array array['profiles','study_preferences','subjects','exams','topics','topic_edges'] loop
    begin
      execute format('select 1 from public.%I',table_name);
      raise exception 'Anonymous access allowed on %',table_name;
    exception when insufficient_privilege then null; end;
  end loop;
end $$;
rollback;
