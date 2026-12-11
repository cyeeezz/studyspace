\set ON_ERROR_STOP on
-- Disposable database only. Apply after 20261213000100_assessments.sql. Rolls back.
begin;
-- Account A: a subject, a ready document with two chunks and two confirmed topics, each linked to one chunk.
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"68a9f953-466d-420f-ac99-dd4496631221","role":"authenticated"}',true);
insert into public.subjects(name,colour) values('Assessment fixture A','mint');
select set_config('fx.subject',(select id::text from public.subjects where name='Assessment fixture A'),true);
insert into public.documents (subject_id,title,source_type,media_type,byte_size,checksum,pasted_text)
values(current_setting('fx.subject')::uuid,'Synthetic cells','paste','text/plain',80,repeat('e',64),'Ribosomes assemble proteins. Mitochondria release energy in respiration.');
do $$
declare sub uuid:=current_setting('fx.subject')::uuid; doc uuid;
begin
  select id into doc from public.documents where subject_id=sub;
  perform public.claim_material_processing(doc,sub,'b23db0ec-530d-41a2-9b6a-897d25d844b8');
  perform public.publish_material_chunks(doc,'b23db0ec-530d-41a2-9b6a-897d25d844b8',null,80,
    '[{"page_number":null,"start_offset":0,"end_offset":29,"content":"Ribosomes assemble proteins."},{"page_number":null,"start_offset":29,"end_offset":80,"content":"Mitochondria release energy in respiration."}]');
  perform set_config('fx.c1',(select id::text from public.document_chunks where document_id=doc and ordinal=0),true);
  perform set_config('fx.c2',(select id::text from public.document_chunks where document_id=doc and ordinal=1),true);
end $$;
insert into public.topics(subject_id,title,summary) values(current_setting('fx.subject')::uuid,'Ribosomes','Protein synthesis.'),(current_setting('fx.subject')::uuid,'Respiration','Energy release.');
select set_config('fx.t1',(select id::text from public.topics where title='Ribosomes'),true);
select set_config('fx.t2',(select id::text from public.topics where title='Respiration'),true);
reset role;
insert into public.topic_analysis_runs(owner_id,subject_id,selection_hash,document_count,source_ids,status)
values('68a9f953-466d-420f-ac99-dd4496631221',current_setting('fx.subject')::uuid,repeat('8',64),1,array[current_setting('fx.c1')::uuid,current_setting('fx.c2')::uuid],'confirmed');
insert into public.topic_material_sources(owner_id,subject_id,topic_id,chunk_id,run_id)
select '68a9f953-466d-420f-ac99-dd4496631221',current_setting('fx.subject')::uuid,t,c,id from public.topic_analysis_runs,
  (values (current_setting('fx.t1')::uuid,current_setting('fx.c1')::uuid),(current_setting('fx.t2')::uuid,current_setting('fx.c2')::uuid)) v(t,c)
where selection_hash=repeat('8',64);
-- A synthetic six-question draft covering every format family. Keys stay in the key column only.
select set_config('fx.draft', jsonb_build_object('title','Cells diagnostic','questions',jsonb_build_array(
  jsonb_build_object('topic_id',current_setting('fx.t1'),'type','multiple-choice','difficulty','Easy','skill','recall','prompt','Which structure assembles proteins?','marks',1,
    'content',jsonb_build_object('options',jsonb_build_array(jsonb_build_object('id','a','label','Ribosome'),jsonb_build_object('id','b','label','Nucleus'),jsonb_build_object('id','c','label','Vacuole'))),
    'key',jsonb_build_object('type','multiple-choice','marks',1,'correct',jsonb_build_array('a'),'explanation','Ribosomes assemble proteins.'),
    'citations',jsonb_build_array(jsonb_build_object('ordinal',1,'chunk_id',current_setting('fx.c1')))),
  jsonb_build_object('topic_id',current_setting('fx.t2'),'type','multiple-select','difficulty','Medium','skill','concept','prompt','Select the statements about mitochondria.','marks',2,
    'content',jsonb_build_object('options',jsonb_build_array(jsonb_build_object('id','a','label','Release energy'),jsonb_build_object('id','b','label','Site of respiration reactions'),jsonb_build_object('id','c','label','Store DNA instructions for proteins'),jsonb_build_object('id','d','label','Assemble proteins'))),
    'key',jsonb_build_object('type','multiple-select','marks',2,'correct',jsonb_build_array('a','b'),'explanation','Mitochondria release energy.'),
    'citations',jsonb_build_array(jsonb_build_object('ordinal',1,'chunk_id',current_setting('fx.c2')))),
  jsonb_build_object('topic_id',current_setting('fx.t1'),'type','blank','difficulty','Easy','skill','recall','prompt','Proteins are assembled by ____.','marks',1,
    'content',jsonb_build_object('blanks',jsonb_build_array(jsonb_build_object('label','Structure'))),
    'key',jsonb_build_object('type','blank','marks',1,'blanks',jsonb_build_array(jsonb_build_object('accepted',jsonb_build_array('ribosomes','ribosome'),'ignoreCase',true)),'explanation','Ribosomes.'),
    'citations',jsonb_build_array(jsonb_build_object('ordinal',1,'chunk_id',current_setting('fx.c1')))),
  jsonb_build_object('topic_id',current_setting('fx.t2'),'type','numeric','difficulty','Medium','skill','calculation','prompt','A cell releases 2 J per second. How much energy in 10 s?','marks',2,
    'content',jsonb_build_object('units',jsonb_build_array(jsonb_build_object('label','J'),jsonb_build_object('label','kJ'))),
    'key',jsonb_build_object('type','numeric','marks',2,'value',20,'tolerance',0.5,'units',jsonb_build_array(jsonb_build_object('label','J','factor',1),jsonb_build_object('label','kJ','factor',1000)),'explanation','2 × 10 = 20 J.'),
    'citations',jsonb_build_array(jsonb_build_object('ordinal',1,'chunk_id',current_setting('fx.c2')))),
  jsonb_build_object('topic_id',current_setting('fx.t2'),'type','structured','difficulty','Hard','skill','application','prompt','Respiration in a muscle cell.','marks',3,
    'content',jsonb_build_object('parts',jsonb_build_array(jsonb_build_object('id','a','type','numeric','prompt','How many seconds in 2 minutes?','marks',1,'difficulty','Easy','content','{}'::jsonb),
      jsonb_build_object('id','b','type','short','prompt','Explain why muscle cells need many mitochondria.','marks',2,'difficulty','Medium','content','{}'::jsonb))),
    'key',jsonb_build_object('type','structured','marks',3,'explanation','Energy demand.','parts',jsonb_build_array(
      jsonb_build_object('id','a','type','numeric','marks',1,'value',120,'tolerance',0,'units','[]'::jsonb,'explanation','2 × 60.'),
      jsonb_build_object('id','b','type','short','marks',2,'model','They release energy for contraction.','rubric',jsonb_build_array(jsonb_build_object('id','1','label','Energy release','marks',1),jsonb_build_object('id','2','label','Links to contraction','marks',1)),'explanation','Energy demand.'))),
    'citations',jsonb_build_array(jsonb_build_object('ordinal',1,'chunk_id',current_setting('fx.c2')))),
  jsonb_build_object('topic_id',current_setting('fx.t1'),'type','long','difficulty','Hard','skill','explanation','prompt','Explain the role of ribosomes in a cell.','marks',3,
    'content','{}'::jsonb,
    'key',jsonb_build_object('type','long','marks',3,'model','Ribosomes assemble proteins.','rubric',jsonb_build_array(jsonb_build_object('id','1','label','Assemble proteins','marks',3)),'explanation','Ribosomes.'),
    'citations',jsonb_build_array(jsonb_build_object('ordinal',1,'chunk_id',current_setting('fx.c1'))))
))::text, false);
set local role authenticated;

do $$
declare sub uuid:=current_setting('fx.subject')::uuid; t1 uuid:=current_setting('fx.t1')::uuid; t2 uuid:=current_setting('fx.t2')::uuid;
  c1 uuid:=current_setting('fx.c1')::uuid; c2 uuid:=current_setting('fx.c2')::uuid; dr jsonb:=current_setting('fx.draft')::jsonb;
  r jsonb; f jsonb; a uuid; att uuid; att2 uuid; s jsonb; q uuid[]; k jsonb; used integer;
begin
  -- Sources must be linked to a selected topic; a topic from another subject or an unlinked chunk is refused.
  if (public.reserve_assessment_generation(sub,'quiz',array[t1],repeat('a',64),array[c2],'{}',false)->>'state') <> 'invalid' then raise exception 'Unlinked source admitted'; end if;
  if (public.reserve_assessment_generation(sub,'quiz',array[gen_random_uuid()],repeat('a',64),array[c1],'{}',false)->>'state') <> 'missing' then raise exception 'Unknown topic admitted'; end if;
  if (public.reserve_assessment_generation(sub,'exam',array[t1],repeat('a',64),array[c1],'{}',false)->>'state') <> 'missing' then raise exception 'Unknown kind admitted'; end if;

  -- A diagnostic that leaves a selected topic uncovered is rejected and nothing is saved.
  r := public.reserve_assessment_generation(sub,'diagnostic',array[t1,t2],repeat('b',64),array[c1,c2],'{"count":6}',false);
  if r->>'state' <> 'reserved' then raise exception 'Diagnostic not reserved: %', r; end if;
  if (public.reserve_assessment_generation(sub,'quiz',array[t1],repeat('c',64),array[c1],'{}',false)->>'state') <> 'busy' then raise exception 'Concurrent generation admitted'; end if;
  f := public.finish_assessment_generation((r->>'id')::uuid,(r->>'reservation')::uuid,
    jsonb_build_object('title','x','questions',jsonb_build_array(dr->'questions'->0)),null,null);
  if f->>'status' <> 'failed' or exists (select from public.assessments) then raise exception 'Uncovered diagnostic saved'; end if;
  perform set_config('fx.failed_run',r->>'id',true);
end $$;
reset role;
update public.resource_generation_runs set created_at = now() - interval '1 minute';
set local role authenticated;

do $$
declare sub uuid:=current_setting('fx.subject')::uuid; t1 uuid:=current_setting('fx.t1')::uuid; t2 uuid:=current_setting('fx.t2')::uuid;
  c1 uuid:=current_setting('fx.c1')::uuid; c2 uuid:=current_setting('fx.c2')::uuid; dr jsonb:=current_setting('fx.draft')::jsonb;
  r jsonb; f jsonb; a uuid; att uuid; att2 uuid; s jsonb; qs uuid[]; review jsonb;
begin
  -- A citation outside the run's sources is rejected.
  r := public.reserve_assessment_generation(sub,'diagnostic',array[t1,t2],repeat('b',64),array[c1,c2],'{"count":6}',false);
  if r->>'state' <> 'reserved' then raise exception 'Diagnostic not reserved after failure: %', r; end if;
  f := public.finish_assessment_generation((r->>'id')::uuid,(r->>'reservation')::uuid,
    jsonb_set(dr,'{questions,0,citations}',jsonb_build_array(jsonb_build_object('ordinal',1,'chunk_id',gen_random_uuid()))),null,null);
  if f->>'status' <> 'failed' then raise exception 'Foreign citation accepted'; end if;
end $$;
reset role;
update public.resource_generation_runs set created_at = now() - interval '2 minutes';
set local role authenticated;

do $$
declare sub uuid:=current_setting('fx.subject')::uuid; t1 uuid:=current_setting('fx.t1')::uuid; t2 uuid:=current_setting('fx.t2')::uuid;
  c1 uuid:=current_setting('fx.c1')::uuid; c2 uuid:=current_setting('fx.c2')::uuid; dr jsonb:=current_setting('fx.draft')::jsonb;
  r jsonb; f jsonb; a uuid; att uuid; att2 uuid; s jsonb; qs uuid[]; review jsonb; used integer;
begin
  r := public.reserve_assessment_generation(sub,'diagnostic',array[t1,t2],repeat('b',64),array[c1,c2],'{"count":6}',false);
  f := public.finish_assessment_generation((r->>'id')::uuid,(r->>'reservation')::uuid,dr,'{"completion_tokens":900}',null);
  if f->>'status' <> 'applied' then raise exception 'Valid diagnostic not saved: %', f; end if;
  a := (f->>'assessment')::uuid;
  if (select count(*) from public.assessment_questions) <> 6 or (select count(*) from public.assessment_citations) <> 6
    or (select count(*) from public.assessment_topics where assessment_id = a) <> 2 then raise exception 'Assessment rows missing'; end if;
  if (select draft::text from public.resource_generation_runs where id = (r->>'id')::uuid) like '%correct%' then raise exception 'Answer keys kept in the run'; end if;
  begin perform 1 from public.assessment_answer_keys; raise exception 'Answer keys readable'; exception when insufficient_privilege then null; end;
  -- Same selection and settings reuse the saved assessment without a new run.
  r := public.reserve_assessment_generation(sub,'diagnostic',array[t1,t2],repeat('b',64),array[c1,c2],'{"count":6}',false);
  if r->>'state' <> 'existing' or (r->>'assessment')::uuid <> a then raise exception 'Duplicate generation admitted: %', r; end if;
  -- Assessments share the learning-resource allowance.
  used := (public.resource_generation_allowance()->>'used')::int;
  if used <> 3 then raise exception 'Allowance not shared: %', used; end if;

  -- Diagnostic attempts never reveal answers before submission and cannot be checked question by question.
  att := public.start_assessment_attempt(a);
  if public.start_assessment_attempt(a) <> att then raise exception 'Open attempt not resumed'; end if;
  if (select mode from public.assessment_attempts where id = att) <> 'diagnostic' then raise exception 'Wrong mode'; end if;
  select array_agg(id order by position) into qs from public.assessment_questions;
  if public.check_assessment_question(att, qs[1], '{"main":"a"}') then raise exception 'Diagnostic question checked early'; end if;
  if public.review_assessment_attempt(att) <> '{}'::jsonb then raise exception 'Keys revealed before submission'; end if;
  if not public.save_assessment_responses(att, jsonb_build_object(qs[1]::text, jsonb_build_object('main','b'))) then raise exception 'Draft not saved'; end if;
  s := public.submit_assessment_attempt(att, jsonb_build_object(
    qs[1]::text, jsonb_build_object('main','a'),
    qs[2]::text, jsonb_build_object('main', jsonb_build_array('a')),
    qs[3]::text, jsonb_build_object('main', jsonb_build_array(' RIBOSOMES ')),
    qs[4]::text, jsonb_build_object('main', jsonb_build_array('0.02','kJ')),
    qs[5]::text, jsonb_build_object('a', jsonb_build_array('120'), 'b', 'They supply energy.')));
  -- 1 (MC) + 0 (partial multiple select) + 1 (blank, case-insensitive) + 2 (0.02 kJ = 20 J) + 1 (part a) assessed; part b pending; long unanswered.
  if s <> '{"earned": 5, "assessed": 7, "pending": 2, "unanswered": 3, "available": 12}'::jsonb then raise exception 'Wrong summary: %', s; end if;
  if (select status from public.assessment_answers where attempt_id = att and question_id = qs[5] and part = 'b') <> 'pending'
    or (select marks from public.assessment_answers where attempt_id = att and question_id = qs[5] and part = 'b') is not null then raise exception 'Written answer scored'; end if;
  if public.save_assessment_responses(att, jsonb_build_object(qs[1]::text, jsonb_build_object('main','c'))) then raise exception 'Submitted attempt changed'; end if;
  if public.submit_assessment_attempt(att, null) <> s then raise exception 'Resubmission changed the result'; end if;
  review := public.review_assessment_attempt(att);
  if (select count(*) from jsonb_object_keys(review)) <> 6 or review->(qs[1]::text)->'correct' <> '["a"]' then raise exception 'Review incomplete'; end if;
  -- Retaking starts a fresh attempt on the same version without generating anything.
  att2 := public.start_assessment_attempt(a);
  if att2 = att or (select count(*) from public.resource_generation_runs) <> 3 then raise exception 'Retake failed'; end if;
  perform set_config('fx.assessment',a::text,true);
  perform set_config('fx.attempt',att::text,true);
  perform set_config('fx.q1',qs[1]::text,true);
end $$;
reset role;
update public.resource_generation_runs set created_at = now() - interval '3 minutes';
set local role authenticated;

do $$
declare sub uuid:=current_setting('fx.subject')::uuid; t1 uuid:=current_setting('fx.t1')::uuid; c1 uuid:=current_setting('fx.c1')::uuid;
  dr jsonb:=current_setting('fx.draft')::jsonb; r jsonb; f jsonb; a uuid; att uuid; q uuid; review jsonb;
begin
  -- Practice: a checked question is locked and only its key is revealed.
  r := public.reserve_assessment_generation(sub,'quiz',array[t1],repeat('d',64),array[c1],'{"count":2}',false);
  f := public.finish_assessment_generation((r->>'id')::uuid,(r->>'reservation')::uuid,
    jsonb_build_object('title','Ribosomes quiz','questions',jsonb_build_array(dr->'questions'->0, dr->'questions'->2)),null,null);
  a := (f->>'assessment')::uuid;
  att := public.start_assessment_attempt(a);
  if (select mode from public.assessment_attempts where id = att) <> 'practice' then raise exception 'Quiz is not practice'; end if;
  select aq.id into q from public.assessment_questions aq join public.assessment_versions v on v.id = aq.version_id where v.assessment_id = a and aq.position = 0;
  if not public.check_assessment_question(att, q, '{"main":"b"}') then raise exception 'Practice check refused'; end if;
  review := public.review_assessment_attempt(att);
  if (select count(*) from jsonb_object_keys(review)) <> 1 or not review ? q::text then raise exception 'Practice review wrong: %', review; end if;
  perform public.save_assessment_responses(att, jsonb_build_object(q::text, jsonb_build_object('main','a')));
  if (select response #>> '{}' from public.assessment_answers where attempt_id = att and question_id = q) <> 'b'
    or (select marks from public.assessment_answers where attempt_id = att and question_id = q) <> 0 then raise exception 'Checked answer changed'; end if;
  if (select count(*) from public.assessment_events where attempt_id = att and kind in ('started','checked')) <> 2 then raise exception 'Events missing'; end if;
  if not public.archive_assessment(a) or public.start_assessment_attempt(a) is not null then raise exception 'Archived quiz started'; end if;
end $$;

-- Account B sees and changes nothing of A's assessments, attempts, answers or keys.
select set_config('request.jwt.claims','{"sub":"10f5f5a7-ef32-465c-b90b-b654eb8143cc","role":"authenticated"}',true);
do $$
declare a uuid:=current_setting('fx.assessment')::uuid; att uuid:=current_setting('fx.attempt')::uuid; q uuid:=current_setting('fx.q1')::uuid;
begin
  if (select count(*) from public.assessments)+(select count(*) from public.assessment_versions)+(select count(*) from public.assessment_topics)
    +(select count(*) from public.assessment_questions)+(select count(*) from public.assessment_citations)+(select count(*) from public.assessment_attempts)
    +(select count(*) from public.assessment_answers)+(select count(*) from public.assessment_events) <> 0 then raise exception 'Foreign assessment rows visible'; end if;
  if public.start_assessment_attempt(a) is not null then raise exception 'Foreign attempt started'; end if;
  if public.save_assessment_responses(att, jsonb_build_object(q::text, jsonb_build_object('main','a'))) then raise exception 'Foreign answer saved'; end if;
  if public.check_assessment_question(att, q, '{}') then raise exception 'Foreign question checked'; end if;
  if public.submit_assessment_attempt(att, null) is not null or public.review_assessment_attempt(att) is not null then raise exception 'Foreign attempt read'; end if;
  if public.archive_assessment(a) is not null then raise exception 'Foreign assessment archived'; end if;
  if (public.reserve_assessment_generation(current_setting('fx.subject')::uuid,'quiz',array[current_setting('fx.t1')::uuid],repeat('e',64),array[current_setting('fx.c1')::uuid],'{}',true)->>'state') <> 'missing' then raise exception 'Foreign subject reserved'; end if;
  begin insert into public.assessment_answers(owner_id,subject_id,attempt_id,question_id,part,max_marks) values(auth.uid(),current_setting('fx.subject')::uuid,att,q,'main',1);
    raise exception 'Direct insert allowed'; exception when insufficient_privilege then null; end;
  begin perform 1 from public.assessment_answer_keys; raise exception 'Keys readable by B'; exception when insufficient_privilege then null; end;
end $$;
set local role anon;
do $$ begin
  begin perform 1 from public.assessments; raise exception 'Anonymous read allowed'; exception when insufficient_privilege then null; end;
  begin perform public.start_assessment_attempt(gen_random_uuid()); raise exception 'Anonymous call allowed'; exception when insufficient_privilege then null; end;
end $$;

-- Deleting a source or a topic keeps submitted attempts and shows the source as removed.
reset role;
delete from public.document_chunks where id = current_setting('fx.c2')::uuid;
delete from public.topics where id = current_setting('fx.t2')::uuid;
do $$ begin
  if exists (select from public.assessment_citations where chunk_id = current_setting('fx.c2')::uuid) then raise exception 'Citation still points at a deleted chunk'; end if;
  if (select count(*) from public.assessment_citations where chunk_id is null) < 1 then raise exception 'Removed source not kept'; end if;
  if (select count(*) from public.assessment_questions where topic_id is null and topic_title = 'Respiration') <> 3 then raise exception 'Topic snapshot lost'; end if;
  if (select submitted_at from public.assessment_attempts where id = current_setting('fx.attempt')::uuid) is null then raise exception 'Attempt lost'; end if;
end $$;

-- Deterministic marking edge cases.
do $$ begin
  if (studyspace_private.mark_part('{"type":"numeric","marks":2,"value":4,"tolerance":0.01,"units":[]}','["4.005"]')->>'marks')::numeric <> 2 then raise exception 'Tolerance'; end if;
  if (studyspace_private.mark_part('{"type":"numeric","marks":2,"value":4,"tolerance":0.01,"units":[]}','["4.1"]')->>'marks')::numeric <> 0 then raise exception 'Outside tolerance'; end if;
  if (studyspace_private.mark_part('{"type":"numeric","marks":2,"value":4,"tolerance":0,"units":[]}','["4e0"]')->>'marks')::numeric <> 2 then raise exception 'Scientific notation'; end if;
  if (studyspace_private.mark_part('{"type":"numeric","marks":2,"value":4,"tolerance":0,"units":[]}','["four"]')->>'marks')::numeric <> 0 then raise exception 'Text accepted'; end if;
  if (studyspace_private.mark_part('{"type":"numeric","marks":2,"value":4,"tolerance":0,"units":[{"label":"s","factor":1}]}','["4"]')->>'marks')::numeric <> 0 then raise exception 'Missing unit accepted'; end if;
  if (studyspace_private.mark_part('{"type":"numeric","marks":1,"value":-3,"tolerance":0,"units":[]}','["−3"]')->>'marks')::numeric <> 1 then raise exception 'Unicode minus'; end if;
  if (studyspace_private.mark_part('{"type":"blank","marks":2,"blanks":[{"accepted":["2"]},{"accepted":["3"]}]}','["2",""]')->>'marks')::numeric <> 0 then raise exception 'Incomplete blanks'; end if;
  if (studyspace_private.mark_part('{"type":"blank","marks":1,"blanks":[{"accepted":["DNA"],"ignoreCase":false}]}','["dna"]')->>'marks')::numeric <> 0 then raise exception 'Case-sensitive blank'; end if;
  if (studyspace_private.mark_part('{"type":"multiple-select","marks":2,"correct":["a","b"]}','["b","a"]')->>'marks')::numeric <> 2 then raise exception 'Order-insensitive selection'; end if;
  if (studyspace_private.mark_part('{"type":"multiple-select","marks":2,"correct":["a","b"]}','["a","b","c"]')->>'marks')::numeric <> 0 then raise exception 'Extra selection'; end if;
  if studyspace_private.mark_part('{"type":"boolean","marks":1,"correct":["false"]}','"  "')->>'status' <> 'unanswered' then raise exception 'Blank response'; end if;
  if studyspace_private.mark_part('{"type":"long","marks":4}','"An answer"')->>'status' <> 'pending' then raise exception 'Written answer not pending'; end if;
end $$;
rollback;
\echo assessment checks passed
