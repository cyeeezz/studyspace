\set ON_ERROR_STOP on
-- Disposable database only. Apply after 20261212000100_learning_resources.sql. Rolls back.
begin;
-- Account A: a subject, a ready document with two chunks, a confirmed topic linked to the first chunk.
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"68a9f953-466d-420f-ac99-dd4496631221","role":"authenticated"}',true);
insert into public.subjects(name,colour) values('Resource fixture A','blue');
select set_config('fx.subject',(select id::text from public.subjects where name='Resource fixture A'),true);
insert into public.documents (subject_id,title,source_type,media_type,byte_size,checksum,pasted_text)
values(current_setting('fx.subject')::uuid,'Synthetic enzymes','paste','text/plain',60,repeat('f',64),'Enzymes are catalysts. Active sites bind substrates. Inhibitors block them.');
do $$
declare sub uuid:=current_setting('fx.subject')::uuid; doc uuid;
begin
  select id into doc from public.documents where subject_id=sub;
  perform public.claim_material_processing(doc,sub,'a23db0ec-530d-41a2-9b6a-897d25d844b8');
  perform public.publish_material_chunks(doc,'a23db0ec-530d-41a2-9b6a-897d25d844b8',null,75,
    '[{"page_number":null,"start_offset":0,"end_offset":40,"content":"Enzymes are catalysts. Active sites bind"},{"page_number":null,"start_offset":30,"end_offset":75,"content":"sites bind substrates. Inhibitors block them."}]');
  perform set_config('fx.c1',(select id::text from public.document_chunks where document_id=doc and ordinal=0),true);
  perform set_config('fx.c2',(select id::text from public.document_chunks where document_id=doc and ordinal=1),true);
end $$;
insert into public.topics(subject_id,title,summary) values(current_setting('fx.subject')::uuid,'Enzyme structure','Active sites.');
select set_config('fx.topic',(select id::text from public.topics where title='Enzyme structure'),true);
reset role;
insert into public.topic_analysis_runs(owner_id,subject_id,selection_hash,document_count,source_ids,status)
values('68a9f953-466d-420f-ac99-dd4496631221',current_setting('fx.subject')::uuid,repeat('9',64),1,array[current_setting('fx.c1')::uuid],'confirmed');
insert into public.topic_material_sources(owner_id,subject_id,topic_id,chunk_id,run_id)
select '68a9f953-466d-420f-ac99-dd4496631221',current_setting('fx.subject')::uuid,current_setting('fx.topic')::uuid,current_setting('fx.c1')::uuid,id
from public.topic_analysis_runs where selection_hash=repeat('9',64);
set local role authenticated;

do $$
declare sub uuid:=current_setting('fx.subject')::uuid; topic uuid:=current_setting('fx.topic')::uuid; c1 uuid:=current_setting('fx.c1')::uuid; c2 uuid:=current_setting('fx.c2')::uuid;
  r jsonb; f jsonb; res uuid; v integer;
begin
  -- Only chunks linked to the topic can be used.
  if (public.reserve_resource_generation(topic,sub,'notes',repeat('a',64),array[c2],false)->>'state') <> 'invalid' then raise exception 'Unlinked source admitted'; end if;
  r:=public.reserve_resource_generation(topic,sub,'notes',repeat('a',64),array[c1],false);
  if r->>'state' <> 'reserved' then raise exception 'Notes not reserved: %',r; end if;
  if (public.reserve_resource_generation(topic,sub,'flashcards',repeat('b',64),array[c1],false)->>'state') <> 'busy' then raise exception 'Concurrent generation admitted'; end if;
  -- A draft citing a chunk outside the reservation is rejected whole.
  begin
    perform public.finish_resource_generation((r->>'id')::uuid,(r->>'reservation')::uuid,
      jsonb_build_object('title','Enzyme structure','body','Notes [1]','citations',jsonb_build_array(jsonb_build_object('ordinal',1,'chunk_id',c2))),null,null);
    raise exception 'Out-of-scope citation saved';
  exception when check_violation then null; end;
  if public.finish_resource_generation((r->>'id')::uuid,gen_random_uuid(),'{}'::jsonb,null,null) is not null then raise exception 'Wrong reservation accepted'; end if;
  f:=public.finish_resource_generation((r->>'id')::uuid,(r->>'reservation')::uuid,
    jsonb_build_object('title','Enzyme structure','body','## Overview\nEnzymes are catalysts. [1]','citations',jsonb_build_array(jsonb_build_object('ordinal',1,'chunk_id',c1))),'{"completion_tokens":10}',null);
  if f->>'status' <> 'applied' then raise exception 'First generation not applied: %',f; end if;
  res:=(f->>'resource')::uuid;
  perform set_config('fx.notes',res::text,true);
  if (select current_version from public.resources where id=res) <> 1 then raise exception 'Wrong first version'; end if;
  if (select document_title from public.resource_citations where card_id is null and version_id=(select id from public.resource_versions where resource_id=res)) <> 'Synthetic enzymes' then raise exception 'Citation snapshot missing'; end if;
  -- Identical requests reuse the saved result; repeats respect the cooldown.
  if (public.reserve_resource_generation(topic,sub,'notes',repeat('a',64),array[c1],false)->>'state') <> 'existing' then raise exception 'Duplicate generation admitted'; end if;
  if (public.reserve_resource_generation(topic,sub,'notes',repeat('a',64),array[c1],true)->>'reason') <> 'cooldown' then raise exception 'Cooldown not enforced'; end if;
end $$;

-- Regeneration waits for review; the earlier version stays current until applied and remains afterwards.
reset role;
update public.resource_generation_runs set created_at=now()-interval '1 hour';
set local role authenticated;
do $$
declare sub uuid:=current_setting('fx.subject')::uuid; topic uuid:=current_setting('fx.topic')::uuid; c1 uuid:=current_setting('fx.c1')::uuid;
  res uuid:=current_setting('fx.notes')::uuid; r jsonb; f jsonb; v integer;
begin
  r:=public.reserve_resource_generation(topic,sub,'notes',repeat('a',64),array[c1],true);
  f:=public.finish_resource_generation((r->>'id')::uuid,(r->>'reservation')::uuid,
    jsonb_build_object('title','Enzyme structure','body','## Overview\nRegenerated. [1]','citations',jsonb_build_array(jsonb_build_object('ordinal',1,'chunk_id',c1))),null,null);
  if f->>'status' <> 'review' then raise exception 'Regeneration applied without review: %',f; end if;
  if (select current_version from public.resources where id=res) <> 1 then raise exception 'Current version replaced early'; end if;
  if public.apply_resource_draft((r->>'id')::uuid) <> res then raise exception 'Draft not applied'; end if;
  if (select count(*) from public.resource_versions where resource_id=res) <> 2 then raise exception 'Earlier version lost'; end if;
  -- Edits are new versions based on the current one, keeping citations.
  v:=public.save_resource_notes(res,2,'## Overview\nMy edited notes. [1]');
  if v <> 3 or (select count(*) from public.resource_citations where version_id=(select id from public.resource_versions where resource_id=res and version=3)) <> 1 then raise exception 'Edit not versioned with citations'; end if;
  begin perform public.save_resource_notes(res,2,'Stale edit'); raise exception 'Stale edit accepted';
  exception when serialization_failure then null; end;
end $$;

-- Flashcards: generation, editing, a session with one rating per card, and completion only when every card is rated.
reset role;
update public.resource_generation_runs set created_at=now()-interval '1 hour';
set local role authenticated;
do $$
declare sub uuid:=current_setting('fx.subject')::uuid; topic uuid:=current_setting('fx.topic')::uuid; c1 uuid:=current_setting('fx.c1')::uuid;
  r jsonb; f jsonb; deck uuid; card1 uuid; card2 uuid; session uuid; extra uuid;
begin
  r:=public.reserve_resource_generation(topic,sub,'flashcards',repeat('b',64),array[c1],false);
  f:=public.finish_resource_generation((r->>'id')::uuid,(r->>'reservation')::uuid, jsonb_build_object('title','Enzyme structure','cards',jsonb_build_array(
    jsonb_build_object('kind','definition','front','What is an enzyme?','back','A biological catalyst.','citations',jsonb_build_array(jsonb_build_object('ordinal',1,'chunk_id',c1))),
    jsonb_build_object('kind','concept','front','What binds the substrate?','back','The active site.','citations',jsonb_build_array(jsonb_build_object('ordinal',1,'chunk_id',c1))))),null,null);
  deck:=(f->>'resource')::uuid;
  perform set_config('fx.deck',deck::text,true);
  select id into card1 from public.flashcards where position=0 and version_id=(select id from public.resource_versions where resource_id=deck);
  select id into card2 from public.flashcards where position=1 and version_id=(select id from public.resource_versions where resource_id=deck);
  perform set_config('fx.card1',card1::text,true);
  if (select count(*) from public.resource_citations where card_id=card1) <> 1 then raise exception 'Card citation missing'; end if;
  if public.save_flashcard(deck,card1,'What is an enzyme? (edited)','A protein catalyst.') <> card1 then raise exception 'Card edit failed'; end if;
  if (select origin from public.flashcards where id=card1) <> 'edited' then raise exception 'Edit not marked'; end if;
  extra:=public.save_flashcard(deck,null,'Manual question','Manual answer');
  if extra is null or not public.archive_flashcard(extra) then raise exception 'Manual card lifecycle failed'; end if;
  session:=public.start_resource_session(deck);
  perform set_config('fx.session',session::text,true);
  if public.start_resource_session(deck) <> session then raise exception 'Open session not resumed'; end if;
  if not public.record_card_review(session,card1,'good',gen_random_uuid()) then raise exception 'Review rejected'; end if;
  perform public.record_card_review(session,card1,'again',gen_random_uuid());
  if (select rating from public.card_reviews where session_id=session and card_id=card1) <> 'good' then raise exception 'Second rating replaced the first'; end if;
  if public.record_card_review(session,extra,'good',gen_random_uuid()) then raise exception 'Archived card reviewed'; end if;
  if public.complete_resource_session(session) then raise exception 'Completed with an unrated card'; end if;
  perform public.record_card_review(session,card2,'easy',gen_random_uuid());
  if not public.complete_resource_session(session) then raise exception 'Completion refused'; end if;
  if public.start_resource_session(deck) = session then raise exception 'Completed session reopened'; end if;
end $$;

-- Account B and the anonymous role cannot read or change A's resources.
select set_config('request.jwt.claims','{"sub":"10f5f5a7-ef32-465c-b90b-b654eb8143cc","role":"authenticated"}',true);
do $$
declare notes uuid:=current_setting('fx.notes')::uuid; deck uuid:=current_setting('fx.deck')::uuid; run uuid;
begin
  if (select count(*) from public.resources)+(select count(*) from public.resource_versions)+(select count(*) from public.flashcards)
    +(select count(*) from public.resource_citations)+(select count(*) from public.resource_sessions)+(select count(*) from public.card_reviews)
    +(select count(*) from public.resource_generation_runs) <> 0 then raise exception 'Foreign resources visible'; end if;
  if (public.reserve_resource_generation(current_setting('fx.topic')::uuid,current_setting('fx.subject')::uuid,'notes',repeat('c',64),array[current_setting('fx.c1')::uuid],true)->>'state') <> 'missing' then raise exception 'Foreign topic reserved'; end if;
  if public.save_resource_notes(notes,3,'Overwrite') is not null then raise exception 'Foreign notes edited'; end if;
  if public.save_flashcard(deck,current_setting('fx.card1')::uuid,'x','y') is not null or public.archive_flashcard(current_setting('fx.card1')::uuid) is not null then raise exception 'Foreign card changed'; end if;
  if public.start_resource_session(deck) is not null then raise exception 'Foreign session started'; end if;
  if public.record_card_review(current_setting('fx.session')::uuid,current_setting('fx.card1')::uuid,'easy',gen_random_uuid()) then raise exception 'Foreign review recorded'; end if;
  if public.complete_resource_session(current_setting('fx.session')::uuid) then raise exception 'Foreign session completed'; end if;
  select id into run from public.resource_generation_runs limit 1;
  begin insert into public.resources(owner_id,subject_id,topic_id,kind,title) values(auth.uid(),current_setting('fx.subject')::uuid,current_setting('fx.topic')::uuid,'notes','x');
    raise exception 'Direct insert allowed'; exception when insufficient_privilege then null; end;
end $$;
set local role anon;
do $$ begin
  begin perform 1 from public.resources; raise exception 'Anonymous read allowed'; exception when insufficient_privilege then null; end;
  begin perform public.start_resource_session(gen_random_uuid()); raise exception 'Anonymous call allowed'; exception when insufficient_privilege then null; end;
end $$;

-- Deleting a source keeps the citation as an explicit removed source, never a broken live reference.
reset role;
delete from public.document_chunks where id=current_setting('fx.c1')::uuid;
do $$ begin
  if exists (select from public.resource_citations where chunk_id is not null) then raise exception 'Citation still points at a deleted chunk'; end if;
  if (select count(*) from public.resource_citations where document_title='Synthetic enzymes') = 0 then raise exception 'Citation snapshot lost'; end if;
end $$;

-- Default generation allowance is 8 per rolling day; an allowance row can raise it.
update public.resource_generation_runs set created_at=least(created_at, now()-interval '1 minute');
insert into public.resource_generation_runs(owner_id,subject_id,topic_id,kind,selection_hash,source_ids,status,failure,created_at)
select '68a9f953-466d-420f-ac99-dd4496631221',current_setting('fx.subject')::uuid,current_setting('fx.topic')::uuid,'notes',lpad(n::text,64,'0'),
  array[current_setting('fx.c2')::uuid],'failed','invalid',now()-interval '2 hours'
from generate_series(1,5) n;
insert into public.topic_material_sources(owner_id,subject_id,topic_id,chunk_id,run_id)
select '68a9f953-466d-420f-ac99-dd4496631221',current_setting('fx.subject')::uuid,current_setting('fx.topic')::uuid,current_setting('fx.c2')::uuid,id
from public.topic_analysis_runs where selection_hash=repeat('9',64);
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"68a9f953-466d-420f-ac99-dd4496631221","role":"authenticated"}',true);
do $$ declare r jsonb; begin
  r:=public.reserve_resource_generation(current_setting('fx.topic')::uuid,current_setting('fx.subject')::uuid,'notes',repeat('d',64),array[current_setting('fx.c2')::uuid],true);
  if r->>'reason' <> 'daily' or r->>'available_at' is null then raise exception 'Daily allowance not enforced: %',r; end if;
end $$;
reset role;
insert into public.topic_analysis_allowances(owner_id,daily_limit,resource_daily_limit) values('68a9f953-466d-420f-ac99-dd4496631221',3,20);
set local role authenticated;
do $$ begin
  if (public.resource_generation_allowance()->>'limit')::int <> 20 then raise exception 'Allowance summary wrong'; end if;
  if (public.reserve_resource_generation(current_setting('fx.topic')::uuid,current_setting('fx.subject')::uuid,'notes',repeat('d',64),array[current_setting('fx.c2')::uuid],true)->>'state') <> 'reserved' then raise exception 'Resource allowance not applied'; end if;
end $$;
rollback;
\echo learning resource checks passed
