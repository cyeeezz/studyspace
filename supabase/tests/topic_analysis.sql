\set ON_ERROR_STOP on
begin;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"68a9f953-466d-420f-ac99-dd4496631221","role":"authenticated"}',true);
insert into public.subjects(name,colour) values('Analysis fixture A','blue');
select set_config('analysis.subject',(select id::text from public.subjects where name='Analysis fixture A'),true);
insert into public.documents (subject_id,title,source_type,media_type,byte_size,checksum,pasted_text)
values(current_setting('analysis.subject')::uuid,'Synthetic glossary','paste','text/plain',37,repeat('d',64),'Synthetic water cycle lesson');
insert into public.topics(subject_id,title,summary)
values(current_setting('analysis.subject')::uuid,'Existing water topic','Manual notes');
update public.topics set position_x=420,position_y=260 where subject_id=current_setting('analysis.subject')::uuid;
do $$
declare sub uuid:=current_setting('analysis.subject')::uuid; doc uuid; src uuid; run jsonb; draft jsonb; t uuid;
begin
  select id into doc from public.documents where subject_id=sub;
  perform public.claim_material_processing(doc,sub,'823db0ec-530d-41a2-9b6a-897d25d844b8');
  perform public.publish_material_chunks(doc,'823db0ec-530d-41a2-9b6a-897d25d844b8',null,28,
    '[{"page_number":null,"start_offset":0,"end_offset":28,"content":"Synthetic water cycle lesson"}]');
  select id into src from public.document_chunks where document_id=doc;
  insert into public.subjects(name,colour) values('Analysis fixture separate subject','blue');
  if (public.reserve_topic_analysis((select id from public.subjects where name='Analysis fixture separate subject'),
    repeat('5',64),array[src],false)->>'state') <> 'invalid' then raise exception 'Same-owner cross-subject source admitted'; end if;
  run:=public.reserve_topic_analysis(sub,repeat('1',64),array[src],false);
  if run->>'state' <> 'reserved' then raise exception 'Could not reserve: %',run; end if;
  if (public.reserve_topic_analysis(sub,repeat('1',64),array[src],false)->>'state') <> 'busy' then raise exception 'Concurrent request admitted'; end if;
  if (public.reserve_topic_analysis(sub,repeat('2',64),array[gen_random_uuid()],true)->>'state') <> 'invalid' then raise exception 'Foreign source admitted'; end if;
  perform set_config('analysis.run',run->>'id',true);
  perform set_config('analysis.chunk',src::text,true);
  draft:=jsonb_build_object('topics',jsonb_build_array(
    jsonb_build_object('key','water','sources',jsonb_build_array(src)),
    jsonb_build_object('key','rain','sources',jsonb_build_array(src))
  ));
  if public.finish_topic_analysis((run->>'id')::uuid,gen_random_uuid(),draft,null,null) then raise exception 'Invalid reservation admitted'; end if;
  if not public.finish_topic_analysis((run->>'id')::uuid,(run->>'reservation')::uuid,draft,null,null) then raise exception 'Finish failed'; end if;
  if (public.reserve_topic_analysis(sub,repeat('1',64),array[src],false)->>'state') <> 'existing' then raise exception 'Identical result not reused'; end if;
  if (public.reserve_topic_analysis(sub,repeat('1',64),array[src],true)->>'state') <> 'limit' then raise exception 'Cooldown failed'; end if;
  select id into t from public.topics where subject_id=sub and title='Existing water topic';
  begin
    perform public.confirm_topic_analysis((run->>'id')::uuid,sub,
      jsonb_build_array(jsonb_build_object('key','water','target',t),jsonb_build_object('key','rain','title','Rainfall','summary','Edited','objectives','Explain rainfall')),
      '[{"source":"water","target":"rain","kind":"prerequisite"},{"source":"rain","target":"water","kind":"prerequisite"}]');
    raise exception 'Cycle admitted';
  exception when check_violation then null;
  end;
  if exists(select from public.topics where subject_id=sub and title='Rainfall') or exists(select from public.topic_material_sources where subject_id=sub) then
    raise exception 'Confirmation did not roll back atomically';
  end if;
  if not public.confirm_topic_analysis((run->>'id')::uuid,sub,
      jsonb_build_array(jsonb_build_object('key','water','target',t),jsonb_build_object('key','rain','title','Rainfall','summary','Edited','objectives','Explain rainfall')),
      '[{"source":"water","target":"rain","kind":"prerequisite"}]') then raise exception 'Confirmation failed'; end if;
  if not public.confirm_topic_analysis((run->>'id')::uuid,sub,'[]','[]') then raise exception 'Replay was not idempotent'; end if;
  if (select count(*) from public.topic_material_sources where subject_id=sub) <> 2 then raise exception 'Sources not saved'; end if;
  if not exists (select from public.topics where id=t and summary='Manual notes' and position_x=420 and position_y=260)
    then raise exception 'Manual topic or position changed'; end if;
end;
$$;
select set_config('request.jwt.claims','{"sub":"10f5f5a7-ef32-465c-b90b-b654eb8143cc","role":"authenticated"}',true);
insert into public.subjects(name,colour) values('Analysis fixture B','blue');
do $$
declare b uuid; a uuid:=current_setting('analysis.subject')::uuid; src uuid:=current_setting('analysis.chunk')::uuid;
begin
  select id into b from public.subjects where name='Analysis fixture B';
  if exists(select id from public.topic_analysis_runs) or exists(select from public.topic_material_sources) then raise exception 'Foreign drafts or sources visible'; end if;
  if public.confirm_topic_analysis(current_setting('analysis.run')::uuid,a,'[]','[]') then raise exception 'Foreign confirmation admitted'; end if;
  if (public.reserve_topic_analysis(a,repeat('3',64),array[src],false)->>'state') <> 'missing' then raise exception 'Foreign subject admitted'; end if;
  if (public.reserve_topic_analysis(b,repeat('4',64),array[src],false)->>'state') <> 'invalid' then raise exception 'Foreign source admitted'; end if;
end;
$$;
set local role anon;
do $$
begin
  begin
    perform id from public.topic_analysis_runs;
    raise exception 'Anonymous run read admitted';
  exception when insufficient_privilege then null;
  end;
end;
$$;
rollback;
select 'Analysis budget, ownership and atomic confirmation checks passed' as result;
