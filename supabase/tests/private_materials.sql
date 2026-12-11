\set ON_ERROR_STOP on
begin;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"68a9f953-466d-420f-ac99-dd4496631221","role":"authenticated"}', true);
insert into public.subjects (name, colour) values ('Private materials A', 'blue');
select set_config('materials.subject_a', (select id::text from public.subjects where name = 'Private materials A'), true);
insert into public.documents (subject_id,title,original_name,source_type,media_type,byte_size,checksum)
values (current_setting('materials.subject_a')::uuid,'Example','example.pdf','file','application/pdf',64,repeat('a',64));
select set_config('materials.doc_a', (select id::text from public.documents where title = 'Example'), true);
select set_config('materials.path_a', (select storage_path from public.documents where title = 'Example'), true);
insert into storage.objects (bucket_id, name) values ('study-materials', current_setting('materials.path_a'));
do $$
declare n integer;
begin
  if (select count(*) from storage.objects) <> 1 then raise exception 'Owner must see the object'; end if;
  update storage.objects set name = name;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'Storage overwrite permitted'; end if;
  delete from storage.objects;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'Storage delete permitted before marking'; end if;
  begin
    insert into storage.objects (bucket_id,name) values ('study-materials', 'forged/original');
    raise exception 'Unregistered path permitted';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.documents (subject_id,title,original_name,source_type,media_type,byte_size,checksum)
    values (current_setting('materials.subject_a')::uuid,'Duplicate','example.pdf','file','application/pdf',64,repeat('a',64));
    raise exception 'Duplicate unexpectedly inserted';
  exception when unique_violation then null;
  end;
  if not public.claim_material_processing(current_setting('materials.doc_a')::uuid,current_setting('materials.subject_a')::uuid,'250f5dbe-1f2e-4334-ad9b-77f00f16241a')
    or public.claim_material_processing(current_setting('materials.doc_a')::uuid,current_setting('materials.subject_a')::uuid,'44a50d5c-189a-45ba-9661-5ee20051ae25')
    then raise exception 'Processing lease could not be exclusively claimed'; end if;
  if public.publish_material_chunks(current_setting('materials.doc_a')::uuid,'44a50d5c-189a-45ba-9661-5ee20051ae25',2,25,
    '[{"page_number":2,"start_offset":0,"end_offset":25,"content":"Synthetic academic text."}]') then
    raise exception 'Stale lease accepted';
  end if;
  begin
    perform public.publish_material_chunks(current_setting('materials.doc_a')::uuid,'250f5dbe-1f2e-4334-ad9b-77f00f16241a',2,25,
      '[{"page_number":4,"start_offset":0,"end_offset":25,"content":"Synthetic academic text."}]');
    raise exception 'Invalid page accepted';
  exception when raise_exception then
    if sqlerrm <> 'Invalid source location' then raise; end if;
  end;
  if exists (select from public.documents where status='ready') or exists (select from public.document_chunks) then
    raise exception 'Invalid publication was not atomic';
  end if;
  if not public.publish_material_chunks(current_setting('materials.doc_a')::uuid,'250f5dbe-1f2e-4334-ad9b-77f00f16241a',2,25,
    '[{"page_number":2,"start_offset":0,"end_offset":25,"content":"Synthetic academic text."}]') then
    raise exception 'Owner could not publish';
  end if;
  if not exists (select from public.document_chunks where page_number=2) then raise exception 'Page not persisted'; end if;
end;
$$;

select set_config('request.jwt.claims', '{"sub":"10f5f5a7-ef32-465c-b90b-b654eb8143cc","role":"authenticated"}', true);
insert into public.subjects (name, colour) values ('Private materials B', 'blue');
insert into public.documents (subject_id,title,source_type,media_type,byte_size,checksum,pasted_text)
select id,'Pasted notes','paste','text/plain',20,repeat('b',64),'Synthetic B notes' from public.subjects where name='Private materials B';
do $$
declare n integer;
begin
  if (select count(*) from public.documents) <> 1 or exists (select from public.documents where id = current_setting('materials.doc_a')::uuid)
    or exists (select from public.document_chunks) or exists (select from storage.objects) then raise exception 'Cross-account read permitted'; end if;
  begin
    insert into public.documents (subject_id,title,source_type,media_type,byte_size,checksum,pasted_text)
    values (current_setting('materials.subject_a')::uuid,'Cross-account link','paste','text/plain',10,repeat('c',64),'Forged text');
    raise exception 'Cross-owner subject reference permitted';
  exception when insufficient_privilege or foreign_key_violation then null;
  end;
  begin
    insert into storage.objects (bucket_id,name) values ('study-materials', current_setting('materials.path_a'));
    raise exception 'Cross-owner storage insert permitted';
  exception when insufficient_privilege then null;
  end;
  update public.documents set title='Forged' where id=current_setting('materials.doc_a')::uuid;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'Foreign document update permitted'; end if;
  delete from storage.objects;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'Foreign storage deletion permitted'; end if;
  if public.remove_material_record(current_setting('materials.doc_a')::uuid) then raise exception 'Foreign document delete permitted'; end if;
end;
$$;

set local role anon;
do $$
begin
  if exists (select from storage.objects) then raise exception 'Anonymous object access permitted'; end if;
  begin
    perform 1 from public.documents;
    raise exception 'Anonymous documents readable';
  exception when insufficient_privilege then null;
  end;
end;
$$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"68a9f953-466d-420f-ac99-dd4496631221","role":"authenticated"}', true);
do $$
begin
  if exists (select from public.documents where title='Pasted notes') then raise exception 'Reverse isolation failed'; end if;
  update public.documents set status='deleting' where id=current_setting('materials.doc_a')::uuid;
  if public.remove_material_record(current_setting('materials.doc_a')::uuid) then raise exception 'Record removed before object'; end if;
  delete from storage.objects where name=current_setting('materials.path_a');
  if not public.remove_material_record(current_setting('materials.doc_a')::uuid) then raise exception 'Owner deletion failed'; end if;
  if exists (select from public.document_chunks) then raise exception 'Orphaned chunk'; end if;
end;
$$;
rollback;
select 'Private materials RLS, Storage policy rehearsal and cleanup passed' as result;
