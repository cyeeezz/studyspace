begin;

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  subject_id uuid not null,
  title text not null check (length(btrim(title)) between 1 and 120),
  original_name text check (length(original_name) between 1 and 180 and original_name !~ '[[:cntrl:]/]'),
  source_type text not null check (source_type in ('file', 'paste')),
  media_type text not null check (media_type in ('application/pdf', 'text/plain')),
  byte_size integer not null check (byte_size between 1 and 3145728),
  storage_path text generated always as (
    case when source_type = 'file' then owner_id::text || '/' || id::text || '/original' end
  ) stored unique,
  checksum text not null check (checksum ~ '^[a-f0-9]{64}$'),
  pasted_text text check (char_length(pasted_text) between 1 and 120000 and octet_length(pasted_text) <= 480000),
  status text not null default 'awaiting_upload' check (status in ('awaiting_upload','processing','ready','failed','unsupported','deleting')),
  error_code text check (error_code in ('storage','timeout','unreadable','encrypted','insufficient','limit','persistence')),
  lease_id uuid,
  lease_until timestamptz,
  page_count integer check (page_count between 1 and 40),
  character_count integer check (character_count between 1 and 120000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (owner_id, subject_id, id),
  unique (owner_id, subject_id, checksum),
  foreign key (owner_id, subject_id) references public.subjects(owner_id, id),
  check ((source_type = 'file' and original_name is not null and pasted_text is null) or
         (source_type = 'paste' and original_name is null and media_type = 'text/plain' and pasted_text is not null)),
  check ((status = 'processing' and lease_id is not null and lease_until is not null) or
         (status <> 'processing' and lease_id is null and lease_until is null)),
  check (status <> 'ready' or (completed_at is not null and character_count is not null))
);

create table public.document_chunks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  subject_id uuid not null,
  document_id uuid not null,
  ordinal integer not null check (ordinal between 0 and 499),
  page_number integer check (page_number between 1 and 40),
  start_offset integer not null check (start_offset >= 0),
  end_offset integer not null check (end_offset > start_offset and end_offset <= 120000),
  content text not null check (char_length(content) between 1 and 2000),
  processing_version integer not null default 1 check (processing_version = 1),
  created_at timestamptz not null default now(),
  unique (document_id, ordinal),
  foreign key (owner_id, subject_id, document_id) references public.documents(owner_id, subject_id, id) on delete cascade
);

create function studyspace_private.check_material_limit() returns trigger
language plpgsql set search_path = '' as $$
begin
  perform 1 from public.subjects where owner_id = new.owner_id and id = new.subject_id and archived_at is null for update;
  if not found then raise exception 'Subject unavailable' using errcode = '42501'; end if;
  if (select count(*) from public.documents where owner_id = new.owner_id and subject_id = new.subject_id) >= 30 then
    raise exception 'Subject material limit reached' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger document_limit before insert on public.documents
for each row execute function studyspace_private.check_material_limit();

alter table public.documents enable row level security;
alter table public.document_chunks enable row level security;
revoke all on public.documents, public.document_chunks from public, anon, authenticated;
grant select on public.documents, public.document_chunks to authenticated;
grant insert (subject_id, title, original_name, source_type, media_type, byte_size, checksum, pasted_text),
  update (title, status, error_code, lease_id, lease_until, updated_at) on public.documents to authenticated;
create policy own_documents_read on public.documents for select to authenticated using ((select auth.uid()) = owner_id);
create policy own_documents_create on public.documents for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy own_documents_update on public.documents for update to authenticated
using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy own_chunks_read on public.document_chunks for select to authenticated using ((select auth.uid()) = owner_id);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('study-materials', 'study-materials', false, 3145728, array['application/pdf','text/plain']);

-- Serialise placement against a document being marked for deletion or processing.
create function studyspace_private.can_place_material(object_name text) returns boolean
language plpgsql security invoker set search_path = '' as $$
begin
  perform 1 from public.documents
    where owner_id = (select auth.uid()) and storage_path = object_name and status = 'awaiting_upload' for share;
  return found;
end;
$$;
revoke all on function studyspace_private.can_place_material(text) from public;
grant execute on function studyspace_private.can_place_material(text) to authenticated;

create policy materials_insert on storage.objects for insert to authenticated
with check (bucket_id = 'study-materials' and studyspace_private.can_place_material(name));
create policy materials_select on storage.objects for select to authenticated using (
  bucket_id = 'study-materials' and exists (
    select 1 from public.documents d where d.storage_path = name and d.owner_id = (select auth.uid())
  )
);
create policy materials_delete on storage.objects for delete to authenticated using (
  bucket_id = 'study-materials' and exists (
    select 1 from public.documents d where d.storage_path = name and d.owner_id = (select auth.uid()) and d.status = 'deleting'
  )
);

create function public.claim_material_processing(document uuid, subject uuid, lease uuid)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  update public.documents d
  set status = 'processing', lease_id = lease, lease_until = now() + interval '2 minutes',
      error_code = null, updated_at = now()
  where d.id = document and d.subject_id = subject and d.owner_id = (select auth.uid())
    and (d.status in ('awaiting_upload','failed','unsupported') or (d.status = 'processing' and d.lease_until <= now()));
  return found;
end;
$$;
revoke all on function public.claim_material_processing(uuid,uuid,uuid) from public, anon;
grant execute on function public.claim_material_processing(uuid,uuid,uuid) to authenticated;

create function public.publish_material_chunks(document uuid, lease uuid, pages integer, characters integer, chunks jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
declare owned public.documents%rowtype;
begin
  select * into owned from public.documents d
    where d.id = document and d.owner_id = (select auth.uid()) and d.status = 'processing'
    and d.lease_id = lease and d.lease_until > now() for update;
  if not found then return false; end if;
  if jsonb_typeof(chunks) is distinct from 'array' or jsonb_array_length(chunks) not between 1 and 500
    or characters not between 1 and 120000 or (owned.media_type = 'application/pdf') <> (pages is not null) then
    raise exception 'Invalid processing result';
  end if;
  delete from public.document_chunks where document_id = owned.id;
  insert into public.document_chunks (owner_id, subject_id, document_id, ordinal, page_number, start_offset, end_offset, content)
  select owned.owner_id, owned.subject_id, owned.id, (entry.position - 1)::int,
    (entry.chunk->>'page_number')::int, (entry.chunk->>'start_offset')::int, (entry.chunk->>'end_offset')::int, entry.chunk->>'content'
  from jsonb_array_elements(chunks) with ordinality as entry(chunk, position)
  where (pages is null and entry.chunk->>'page_number' is null) or (entry.chunk->>'page_number')::int between 1 and pages;
  if (select count(*) from public.document_chunks where document_id = owned.id) <> jsonb_array_length(chunks) then
    raise exception 'Invalid source location';
  end if;
  update public.documents set status = 'ready', page_count = pages, character_count = characters, error_code = null,
    completed_at = now(), updated_at = now(), lease_id = null, lease_until = null where id = owned.id;
  return true;
end;
$$;

create function public.remove_material_record(document uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare owned public.documents%rowtype;
begin
  select * into owned from public.documents d where d.id = document and d.owner_id = (select auth.uid())
    and d.status = 'deleting' for update;
  if not found or exists (select 1 from storage.objects o where o.bucket_id = 'study-materials' and o.name = owned.storage_path)
    then return false;
  end if;
  delete from public.documents where id = owned.id;
  return true;
end;
$$;

revoke all on function public.publish_material_chunks(uuid,uuid,integer,integer,jsonb), public.remove_material_record(uuid) from public, anon;
grant execute on function public.publish_material_chunks(uuid,uuid,integer,integer,jsonb), public.remove_material_record(uuid) to authenticated;

commit;
