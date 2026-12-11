-- Milestone 4A: source-grounded notes and flashcards, versions, citations, sessions and self-reported card reviews.
-- Additive. Clients get read access to their own rows; every write goes through an owner-checking function.
begin;

create table public.resources (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  subject_id uuid not null,
  topic_id uuid not null,
  kind text not null check (kind in ('notes','flashcards')),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  current_version integer not null default 1 check (current_version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, subject_id, id),
  unique (owner_id, topic_id, kind),
  foreign key (owner_id, subject_id, topic_id) references public.topics(owner_id, subject_id, id) on delete cascade
);

-- Immutable versions: an edit or an accepted regeneration adds a version, so earlier content is never overwritten.
create table public.resource_versions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  subject_id uuid not null,
  resource_id uuid not null,
  version integer not null check (version >= 1),
  origin text not null check (origin in ('generated','edited')),
  body text check (char_length(body) <= 60000),
  generation_run_id uuid,
  created_at timestamptz not null default now(),
  unique (resource_id, version),
  unique (owner_id, subject_id, id),
  foreign key (owner_id, subject_id, resource_id) references public.resources(owner_id, subject_id, id) on delete cascade
);

create table public.flashcards (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  subject_id uuid not null,
  version_id uuid not null,
  position integer not null check (position between 0 and 199),
  kind text not null check (kind in ('definition','concept','comparison','process','formula','application','cloze','reverse','manual')),
  front text not null check (char_length(btrim(front)) between 1 and 500),
  back text not null check (char_length(btrim(back)) between 1 and 1500),
  origin text not null check (origin in ('generated','edited','manual')),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, subject_id, id),
  foreign key (owner_id, subject_id, version_id) references public.resource_versions(owner_id, subject_id, id) on delete cascade
);
create index flashcards_version on public.flashcards (version_id, position);

-- A citation keeps a title/page snapshot. When its chunk is deleted, chunk_id becomes null: shown as a removed source.
create table public.resource_citations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  subject_id uuid not null,
  version_id uuid not null,
  card_id uuid,
  ordinal smallint not null check (ordinal between 1 and 40),
  chunk_id uuid,
  document_title text not null check (char_length(document_title) between 1 and 180),
  page_number integer,
  foreign key (owner_id, subject_id, version_id) references public.resource_versions(owner_id, subject_id, id) on delete cascade,
  foreign key (owner_id, subject_id, card_id) references public.flashcards(owner_id, subject_id, id) on delete cascade,
  foreign key (owner_id, subject_id, chunk_id) references public.document_chunks(owner_id, subject_id, id) on delete set null (chunk_id)
);
create unique index resource_citations_version on public.resource_citations (version_id, ordinal) where card_id is null;
create unique index resource_citations_card on public.resource_citations (card_id, ordinal) where card_id is not null;
create index resource_citations_chunk on public.resource_citations (chunk_id);

create table public.resource_generation_runs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  subject_id uuid not null,
  topic_id uuid not null,
  kind text not null check (kind in ('notes','flashcards')),
  selection_hash text not null check (selection_hash ~ '^[a-f0-9]{64}$'),
  source_ids uuid[] not null check (cardinality(source_ids) between 1 and 12),
  status text not null default 'generating' check (status in ('generating','review','applied','failed','discarded')),
  draft jsonb check (octet_length(draft::text) <= 80000),
  usage jsonb check (octet_length(usage::text) <= 1024),
  failure text check (failure in ('truncated','invalid_json','schema','sources','invalid','unavailable','rate_limit','not_sent','interrupted')),
  reservation uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  unique (owner_id, subject_id, id),
  foreign key (owner_id, subject_id, topic_id) references public.topics(owner_id, subject_id, id) on delete cascade
);
create index resource_runs_owner_date on public.resource_generation_runs (owner_id, created_at desc);
create index resource_runs_global_date on public.resource_generation_runs (created_at desc);
create unique index resource_runs_active_owner on public.resource_generation_runs (owner_id) where status = 'generating';
alter table public.resource_versions add foreign key (owner_id, subject_id, generation_run_id)
  references public.resource_generation_runs(owner_id, subject_id, id) on delete set null (generation_run_id);

-- One study session per resource version; completing it is recorded evidence of studying, not mastery.
create table public.resource_sessions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  subject_id uuid not null,
  topic_id uuid not null,
  resource_id uuid not null,
  version_id uuid not null,
  kind text not null check (kind in ('notes','flashcards')),
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (owner_id, subject_id, id),
  foreign key (owner_id, subject_id, resource_id) references public.resources(owner_id, subject_id, id) on delete cascade,
  foreign key (owner_id, subject_id, version_id) references public.resource_versions(owner_id, subject_id, id) on delete cascade
);
create index resource_sessions_open on public.resource_sessions (owner_id, resource_id) where completed_at is null;

-- Self-reported recall, kept apart from objective assessment evidence. One rating per card per session.
create table public.card_reviews (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  subject_id uuid not null,
  topic_id uuid not null,
  session_id uuid not null,
  card_id uuid not null,
  rating text not null check (rating in ('again','hard','good','easy')),
  request_id uuid not null unique,
  reviewed_at timestamptz not null default now(),
  unique (session_id, card_id),
  foreign key (owner_id, subject_id, session_id) references public.resource_sessions(owner_id, subject_id, id) on delete cascade,
  foreign key (owner_id, subject_id, card_id) references public.flashcards(owner_id, subject_id, id) on delete cascade
);

-- Optional per-account generation allowance, set only in the SQL editor (the table already denies all user access).
alter table public.topic_analysis_allowances add column resource_daily_limit integer check (resource_daily_limit between 1 and 40);

do $$
declare t text;
begin
  foreach t in array array['resources','resource_versions','flashcards','resource_citations','resource_generation_runs','resource_sessions','card_reviews'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('create policy own_%s on public.%I for select to authenticated using (owner_id = (select auth.uid()))', t, t);
  end loop;
end $$;
grant select on public.resources, public.resource_versions, public.flashcards, public.resource_citations, public.resource_sessions, public.card_reviews to authenticated;
grant select (id,owner_id,subject_id,topic_id,kind,selection_hash,source_ids,status,draft,usage,failure,created_at)
  on public.resource_generation_runs to authenticated;

-- Copies validated citations into a version, snapshotting title and page and refusing sources outside the run.
create function studyspace_private.add_citations(u uuid, p_subject uuid, p_version uuid, p_card uuid, p_citations jsonb, p_allowed uuid[])
returns void language plpgsql security definer set search_path = '' as $$
declare item jsonb; chunk uuid;
begin
  for item in select value from jsonb_array_elements(coalesce(p_citations, '[]'::jsonb)) loop
    chunk := (item->>'chunk_id')::uuid;
    if p_allowed is not null and not (chunk = any(p_allowed)) then raise exception 'Invalid source' using errcode = '23514'; end if;
    insert into public.resource_citations(owner_id, subject_id, version_id, card_id, ordinal, chunk_id, document_title, page_number)
      select u, p_subject, p_version, p_card, (item->>'ordinal')::smallint, c.id, d.title, c.page_number
      from public.document_chunks c join public.documents d on d.id = c.document_id
      where c.id = chunk and c.owner_id = u and c.subject_id = p_subject and d.status = 'ready';
    if not found then raise exception 'Source unavailable' using errcode = '23514'; end if;
  end loop;
end $$;

-- Writes a validated draft as a new current version (creating the resource on first generation).
create function studyspace_private.apply_draft(r public.resource_generation_runs)
returns uuid language plpgsql security definer set search_path = '' as $$
declare res public.resources%rowtype; ver uuid; next_version integer; card jsonb; card_id uuid; pos integer := 0;
begin
  select * into res from public.resources where owner_id = r.owner_id and topic_id = r.topic_id and kind = r.kind for update;
  if not found then
    insert into public.resources(owner_id, subject_id, topic_id, kind, title)
      values (r.owner_id, r.subject_id, r.topic_id, r.kind, left(btrim(r.draft->>'title'), 120)) returning * into res;
    next_version := 1;
  else
    next_version := res.current_version + 1;
  end if;
  insert into public.resource_versions(owner_id, subject_id, resource_id, version, origin, body, generation_run_id)
    values (r.owner_id, r.subject_id, res.id, next_version, 'generated', case when r.kind = 'notes' then r.draft->>'body' end, r.id)
    returning id into ver;
  update public.resources set current_version = next_version, updated_at = now() where id = res.id;
  if r.kind = 'notes' then
    perform studyspace_private.add_citations(r.owner_id, r.subject_id, ver, null, r.draft->'citations', r.source_ids);
  else
    for card in select value from jsonb_array_elements(r.draft->'cards') loop
      insert into public.flashcards(owner_id, subject_id, version_id, position, kind, front, back, origin)
        values (r.owner_id, r.subject_id, ver, pos, card->>'kind', card->>'front', card->>'back', 'generated') returning id into card_id;
      perform studyspace_private.add_citations(r.owner_id, r.subject_id, ver, card_id, card->'citations', r.source_ids);
      pos := pos + 1;
    end loop;
  end if;
  return res.id;
end $$;
revoke all on function studyspace_private.add_citations(uuid,uuid,uuid,uuid,jsonb,uuid[]), studyspace_private.apply_draft(public.resource_generation_runs) from public;

create function public.reserve_resource_generation(p_topic uuid, p_subject uuid, p_kind text, p_hash text, p_sources uuid[], p_repeat boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); r public.resource_generation_runs%rowtype; lim integer; used integer; last_at timestamptz; avail timestamptz; nc integer;
begin
  if u is null or p_kind not in ('notes','flashcards')
    or not exists (select from public.topics t join public.subjects s on s.owner_id = t.owner_id and s.id = t.subject_id
      where t.owner_id = u and t.id = p_topic and t.subject_id = p_subject and s.archived_at is null)
    then return jsonb_build_object('state','missing'); end if;
  if cardinality(p_sources) is null or cardinality(p_sources) not between 1 and 12 then return jsonb_build_object('state','invalid'); end if;
  -- Sources must be ready chunks the topic is linked to.
  select count(*) into nc from public.topic_material_sources m join public.document_chunks c on c.id = m.chunk_id
    join public.documents d on d.id = c.document_id
    where m.owner_id = u and m.subject_id = p_subject and m.chunk_id = any(p_sources) and d.status = 'ready'
      and (m.topic_id = p_topic or m.topic_id in (select id from public.topics where owner_id = u and parent_id = p_topic));
  if nc < cardinality(p_sources) then return jsonb_build_object('state','invalid'); end if;
  perform pg_catalog.pg_advisory_xact_lock(3494382, 404);
  update public.resource_generation_runs set status = 'failed', failure = 'interrupted'
    where owner_id = u and status = 'generating' and created_at < now() - interval '3 minutes';
  if exists (select from public.resource_generation_runs where owner_id = u and status = 'generating') then return jsonb_build_object('state','busy'); end if;
  if not coalesce(p_repeat, false) then
    select * into r from public.resource_generation_runs where owner_id = u and topic_id = p_topic and kind = p_kind
      and selection_hash = p_hash and status in ('review','applied') order by created_at desc limit 1;
    if found then return jsonb_build_object('state','existing','id',r.id); end if;
  end if;
  select max(created_at) into last_at from public.resource_generation_runs where owner_id = u and created_at > now() - interval '15 seconds';
  if last_at is not null then return jsonb_build_object('state','limit','reason','cooldown','available_at',last_at + interval '15 seconds'); end if;
  lim := coalesce((select resource_daily_limit from public.topic_analysis_allowances where owner_id = u), 8);
  select count(*) into used from public.resource_generation_runs
    where owner_id = u and created_at > now() - interval '24 hours' and failure is distinct from 'not_sent';
  if used >= lim then
    select created_at + interval '24 hours' into avail from public.resource_generation_runs
      where owner_id = u and created_at > now() - interval '24 hours' and failure is distinct from 'not_sent'
      order by created_at desc offset lim - 1 limit 1;
    return jsonb_build_object('state','limit','reason','daily','available_at',avail); end if;
  if (select count(*) from public.resource_generation_runs where created_at > now() - interval '24 hours' and failure is distinct from 'not_sent') >= 60 then
    return jsonb_build_object('state','limit','reason','global'); end if;
  if (select count(*) from public.resource_generation_runs where status = 'generating' and created_at > now() - interval '3 minutes') >= 3 then
    return jsonb_build_object('state','limit','reason','busy'); end if;
  insert into public.resource_generation_runs(owner_id, subject_id, topic_id, kind, selection_hash, source_ids)
    values (u, p_subject, p_topic, p_kind, p_hash, p_sources) returning * into r;
  return jsonb_build_object('state','reserved','id',r.id,'reservation',r.reservation);
end $$;

-- Saves the outcome. A first generation is applied immediately; a regeneration waits for review so the current version stays.
create function public.finish_resource_generation(p_run uuid, p_reservation uuid, p_draft jsonb, p_usage jsonb, p_failure text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.resource_generation_runs%rowtype; existing boolean; res uuid;
begin
  select * into r from public.resource_generation_runs where id = p_run and owner_id = auth.uid() and reservation = p_reservation
    and status = 'generating' and created_at > now() - interval '3 minutes' for update;
  if not found then return null; end if;
  if p_draft is null then
    update public.resource_generation_runs set status = 'failed', usage = p_usage, failure = coalesce(p_failure, 'invalid') where id = r.id;
    return jsonb_build_object('status','failed');
  end if;
  existing := exists (select from public.resources where owner_id = r.owner_id and topic_id = r.topic_id and kind = r.kind);
  update public.resource_generation_runs set draft = p_draft, usage = p_usage, status = case when existing then 'review' else 'applied' end
    where id = r.id returning * into r;
  if existing then return jsonb_build_object('status','review'); end if;
  res := studyspace_private.apply_draft(r);
  return jsonb_build_object('status','applied','resource',res);
end $$;

create function public.apply_resource_draft(p_run uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare r public.resource_generation_runs%rowtype; res uuid;
begin
  select * into r from public.resource_generation_runs where id = p_run and owner_id = auth.uid() and status = 'review' for update;
  if not found then return null; end if;
  update public.resource_generation_runs set status = 'applied' where id = r.id;
  res := studyspace_private.apply_draft(r);
  return res;
end $$;

create function public.discard_resource_draft(p_run uuid)
returns boolean language sql security definer set search_path = '' as $$
  update public.resource_generation_runs set status = 'discarded' where id = p_run and owner_id = auth.uid() and status = 'review' returning true;
$$;

-- An edit becomes a new version only when it is based on the current one, so concurrent edits cannot overwrite each other.
create function public.save_resource_notes(p_resource uuid, p_base_version integer, p_body text)
returns integer language plpgsql security definer set search_path = '' as $$
declare res public.resources%rowtype; previous uuid; ver uuid;
begin
  select * into res from public.resources where id = p_resource and owner_id = auth.uid() and kind = 'notes' for update;
  if not found then return null; end if;
  if res.current_version <> p_base_version then raise exception 'These notes changed in another session' using errcode = '40001'; end if;
  if char_length(btrim(coalesce(p_body, ''))) = 0 then raise exception 'Notes cannot be empty' using errcode = '23514'; end if;
  select id into previous from public.resource_versions where resource_id = res.id and version = res.current_version;
  insert into public.resource_versions(owner_id, subject_id, resource_id, version, origin, body)
    values (res.owner_id, res.subject_id, res.id, res.current_version + 1, 'edited', p_body) returning id into ver;
  insert into public.resource_citations(owner_id, subject_id, version_id, card_id, ordinal, chunk_id, document_title, page_number)
    select owner_id, subject_id, ver, null, ordinal, chunk_id, document_title, page_number
    from public.resource_citations where version_id = previous and card_id is null;
  update public.resources set current_version = res.current_version + 1, updated_at = now() where id = res.id;
  return res.current_version + 1;
end $$;

-- Adds a card (p_card null) or edits one on the deck's current version. Citations stay with the edited card.
create function public.save_flashcard(p_resource uuid, p_card uuid, p_front text, p_back text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare res public.resources%rowtype; ver uuid; card uuid; pos integer;
begin
  select * into res from public.resources where id = p_resource and owner_id = auth.uid() and kind = 'flashcards';
  if not found then return null; end if;
  select id into ver from public.resource_versions where resource_id = res.id and version = res.current_version;
  if p_card is null then
    select coalesce(max(position) + 1, 0) into pos from public.flashcards where version_id = ver;
    insert into public.flashcards(owner_id, subject_id, version_id, position, kind, front, back, origin)
      values (res.owner_id, res.subject_id, ver, pos, 'manual', btrim(p_front), btrim(p_back), 'manual') returning id into card;
  else
    update public.flashcards set front = btrim(p_front), back = btrim(p_back), updated_at = now(),
      origin = case when origin = 'manual' then 'manual' else 'edited' end
      where id = p_card and owner_id = res.owner_id and version_id = ver and archived_at is null returning id into card;
  end if;
  return card;
end $$;

create function public.archive_flashcard(p_card uuid)
returns boolean language sql security definer set search_path = '' as $$
  update public.flashcards set archived_at = now(), updated_at = now()
  where id = p_card and owner_id = auth.uid() and archived_at is null returning true;
$$;

-- Resumes the open session for the current version or starts one.
create function public.start_resource_session(p_resource uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare res public.resources%rowtype; ver uuid; session uuid;
begin
  select * into res from public.resources where id = p_resource and owner_id = auth.uid();
  if not found then return null; end if;
  select id into ver from public.resource_versions where resource_id = res.id and version = res.current_version;
  select id into session from public.resource_sessions where owner_id = res.owner_id and resource_id = res.id and version_id = ver
    and completed_at is null order by started_at desc limit 1;
  if found then return session; end if;
  insert into public.resource_sessions(owner_id, subject_id, topic_id, resource_id, version_id, kind)
    values (res.owner_id, res.subject_id, res.topic_id, res.id, ver, res.kind) returning id into session;
  return session;
end $$;

create function public.record_card_review(p_session uuid, p_card uuid, p_rating text, p_request uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare s public.resource_sessions%rowtype;
begin
  select * into s from public.resource_sessions where id = p_session and owner_id = auth.uid() and kind = 'flashcards' and completed_at is null;
  if not found or not exists (select from public.flashcards where id = p_card and version_id = s.version_id and archived_at is null) then return false; end if;
  insert into public.card_reviews(owner_id, subject_id, topic_id, session_id, card_id, rating, request_id)
    values (s.owner_id, s.subject_id, s.topic_id, s.id, p_card, p_rating, p_request)
    on conflict do nothing;
  return true;
end $$;

-- A flashcard session completes only after every active card is rated; a notes session completes on explicit review.
create function public.complete_resource_session(p_session uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare s public.resource_sessions%rowtype;
begin
  select * into s from public.resource_sessions where id = p_session and owner_id = auth.uid() for update;
  if not found then return false; end if;
  if s.completed_at is not null then return true; end if;
  if s.kind = 'flashcards' and exists (select from public.flashcards f where f.version_id = s.version_id and f.archived_at is null
      and not exists (select from public.card_reviews c where c.session_id = s.id and c.card_id = f.id)) then return false; end if;
  update public.resource_sessions set completed_at = now() where id = s.id;
  return true;
end $$;

-- Read-only summary of the caller's own generation allowance.
create function public.resource_generation_allowance()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := auth.uid(); lim integer; used integer; avail timestamptz;
begin
  if u is null then return null; end if;
  lim := coalesce((select resource_daily_limit from public.topic_analysis_allowances where owner_id = u), 8);
  select count(*) into used from public.resource_generation_runs
    where owner_id = u and created_at > now() - interval '24 hours' and failure is distinct from 'not_sent';
  if used >= lim then
    select created_at + interval '24 hours' into avail from public.resource_generation_runs
      where owner_id = u and created_at > now() - interval '24 hours' and failure is distinct from 'not_sent'
      order by created_at desc offset lim - 1 limit 1;
  end if;
  return jsonb_build_object('limit', lim, 'used', least(used, lim), 'available_at', avail);
end $$;

revoke all on function public.reserve_resource_generation(uuid,uuid,text,text,uuid[],boolean), public.finish_resource_generation(uuid,uuid,jsonb,jsonb,text),
  public.apply_resource_draft(uuid), public.discard_resource_draft(uuid), public.save_resource_notes(uuid,integer,text),
  public.save_flashcard(uuid,uuid,text,text), public.archive_flashcard(uuid), public.start_resource_session(uuid),
  public.record_card_review(uuid,uuid,text,uuid), public.complete_resource_session(uuid), public.resource_generation_allowance() from public, anon;
grant execute on function public.reserve_resource_generation(uuid,uuid,text,text,uuid[],boolean), public.finish_resource_generation(uuid,uuid,jsonb,jsonb,text),
  public.apply_resource_draft(uuid), public.discard_resource_draft(uuid), public.save_resource_notes(uuid,integer,text),
  public.save_flashcard(uuid,uuid,text,text), public.archive_flashcard(uuid), public.start_resource_session(uuid),
  public.record_card_review(uuid,uuid,text,uuid), public.complete_resource_session(uuid), public.resource_generation_allowance() to authenticated;
commit;
