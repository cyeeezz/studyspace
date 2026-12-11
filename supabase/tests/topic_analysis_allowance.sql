\set ON_ERROR_STOP on
-- Disposable database only. Apply after 20261211000300_topic_analysis_allowance.sql. Rolls back.
begin;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"68a9f953-466d-420f-ac99-dd4496631221","role":"authenticated"}',true);
insert into public.subjects(name,colour) values('Allowance fixture A','blue');
select set_config('allowance.subject',(select id::text from public.subjects where name='Allowance fixture A'),true);
insert into public.documents (subject_id,title,source_type,media_type,byte_size,checksum,pasted_text)
values(current_setting('allowance.subject')::uuid,'Allowance glossary','paste','text/plain',30,repeat('e',64),'Synthetic allowance lesson text');
do $$
declare sub uuid:=current_setting('allowance.subject')::uuid; doc uuid;
begin
  select id into doc from public.documents where subject_id=sub;
  perform public.claim_material_processing(doc,sub,'923db0ec-530d-41a2-9b6a-897d25d844b8');
  perform public.publish_material_chunks(doc,'923db0ec-530d-41a2-9b6a-897d25d844b8',null,31,
    '[{"page_number":null,"start_offset":0,"end_offset":31,"content":"Synthetic allowance lesson text"}]');
  perform set_config('allowance.chunk',(select id::text from public.document_chunks where document_id=doc),true);
end $$;

-- Ordinary users cannot read, grant or change an allowance.
do $$ begin
  begin perform 1 from public.topic_analysis_allowances; raise exception 'Allowance table readable';
  exception when insufficient_privilege then null; end;
  begin insert into public.topic_analysis_allowances(owner_id,daily_limit) values(auth.uid(),10); raise exception 'Self-granted allowance';
  exception when insufficient_privilege then null; end;
end $$;

-- Three counted runs earlier today exhaust the default allowance of 3.
reset role;
insert into public.topic_analysis_runs(owner_id,subject_id,selection_hash,document_count,source_ids,status,failure,created_at)
select '68a9f953-466d-420f-ac99-dd4496631221',current_setting('allowance.subject')::uuid,repeat(h,64),1,
  array[current_setting('allowance.chunk')::uuid],'failed','invalid',now()-age
from (values ('a',interval '2 hours'),('b',interval '3 hours'),('c',interval '4 hours')) v(h,age);
set local role authenticated;
do $$
declare sub uuid:=current_setting('allowance.subject')::uuid; src uuid:=current_setting('allowance.chunk')::uuid; r jsonb; a jsonb;
begin
  r:=public.reserve_topic_analysis(sub,repeat('d',64),array[src],true);
  if r->>'state' <> 'limit' or r->>'reason' <> 'daily' then raise exception 'Default allowance not enforced: %',r; end if;
  if abs(extract(epoch from (r->>'available_at')::timestamptz - (now()+interval '20 hours'))) > 5 then raise exception 'Wrong next slot: %',r; end if;
  a:=public.topic_analysis_allowance();
  if (a->>'limit')::int <> 3 or (a->>'used')::int <> 3 or a->>'available_at' is null then raise exception 'Allowance summary wrong: %',a; end if;
end $$;

-- A provably unsent reservation does not count towards the allowance, but the cooldown still applies.
reset role;
update public.topic_analysis_runs set failure='not_sent' where selection_hash=repeat('a',64);
set local role authenticated;
do $$
declare sub uuid:=current_setting('allowance.subject')::uuid; src uuid:=current_setting('allowance.chunk')::uuid; r jsonb;
begin
  if (public.topic_analysis_allowance()->>'used')::int <> 2 then raise exception 'Unsent run counted'; end if;
  r:=public.reserve_topic_analysis(sub,repeat('d',64),array[src],true);
  if r->>'state' <> 'reserved' then raise exception 'Reservation refused after unsent run: %',r; end if;
  if public.finish_topic_analysis((r->>'id')::uuid,gen_random_uuid(),null,null,'not_sent') then raise exception 'Release without reservation token'; end if;
  if not public.finish_topic_analysis((r->>'id')::uuid,(r->>'reservation')::uuid,null,null,'not_sent') then raise exception 'Release failed'; end if;
  r:=public.reserve_topic_analysis(sub,repeat('e',64),array[src],true);
  if r->>'state' <> 'limit' or r->>'reason' <> 'cooldown' or r->>'available_at' is null then raise exception 'Cooldown not enforced: %',r; end if;
end $$;

-- A designated development account gets its own allowance (capped at 10); others keep 3.
reset role;
update public.topic_analysis_runs set created_at=now()-interval '5 minutes', failure='invalid' where selection_hash=repeat('d',64);
insert into public.topic_analysis_allowances(owner_id,daily_limit,note) values('68a9f953-466d-420f-ac99-dd4496631221',10,'Development account');
do $$ begin
  begin update public.topic_analysis_allowances set daily_limit=11; raise exception 'Allowance above 10 accepted';
  exception when check_violation then null; end;
end $$;
set local role authenticated;
do $$
declare sub uuid:=current_setting('allowance.subject')::uuid; src uuid:=current_setting('allowance.chunk')::uuid; r jsonb; a jsonb;
begin
  a:=public.topic_analysis_allowance();
  if (a->>'limit')::int <> 10 or (a->>'used')::int <> 3 then raise exception 'Development allowance not applied: %',a; end if;
  r:=public.reserve_topic_analysis(sub,repeat('f',64),array[src],true);
  if r->>'state' <> 'reserved' then raise exception 'Development allowance refused: %',r; end if;
  perform public.finish_topic_analysis((r->>'id')::uuid,(r->>'reservation')::uuid,null,null,'truncated');
end $$;
select set_config('request.jwt.claims','{"sub":"10f5f5a7-ef32-465c-b90b-b654eb8143cc","role":"authenticated"}',true);
do $$ begin
  if (public.topic_analysis_allowance()->>'limit')::int <> 3 then raise exception 'Other account inherited the allowance'; end if;
end $$;

-- The global allowance of 20 still applies to the development account.
reset role;
insert into public.subjects(owner_id,name,colour) values('10f5f5a7-ef32-465c-b90b-b654eb8143cc','Allowance fixture B','blue');
insert into public.topic_analysis_runs(owner_id,subject_id,selection_hash,document_count,source_ids,status,failure,created_at)
select '10f5f5a7-ef32-465c-b90b-b654eb8143cc',(select id from public.subjects where name='Allowance fixture B'),
  lpad(n::text,64,'0'),1,array[gen_random_uuid()],'failed','invalid',now()-interval '1 hour'-n*interval '1 minute'
from generate_series(1,16) n;
update public.topic_analysis_runs set created_at=now()-interval '10 minutes' where selection_hash=repeat('f',64);
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"68a9f953-466d-420f-ac99-dd4496631221","role":"authenticated"}',true);
do $$
declare r jsonb;
begin
  r:=public.reserve_topic_analysis(current_setting('allowance.subject')::uuid,repeat('9',64),array[current_setting('allowance.chunk')::uuid],true);
  if r->>'state' <> 'limit' or r->>'reason' <> 'global' then raise exception 'Global allowance not enforced: %',r; end if;
end $$;
rollback;
\echo topic analysis allowance checks passed
