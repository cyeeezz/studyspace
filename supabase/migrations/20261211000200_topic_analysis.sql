begin;

create table public.topic_analysis_runs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  subject_id uuid not null,
  selection_hash text not null check (selection_hash ~ '^[a-f0-9]{64}$'),
  document_count integer not null check (document_count between 1 and 3),
  source_ids uuid[] not null check (cardinality(source_ids) between 1 and 18),
  status text not null default 'analysing' check (status in ('analysing','review','confirmed','failed')),
  draft jsonb check (octet_length(draft::text) <= 48000),
  usage jsonb check (octet_length(usage::text) <= 1024),
  failure text check (failure in ('invalid','unavailable','rate_limit','interrupted')),
  reservation uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  confirmed_at timestamptz,
  unique (owner_id, subject_id, id),
  foreign key (owner_id,subject_id) references public.subjects(owner_id,id) on delete cascade
);
create index analysis_owner_date on public.topic_analysis_runs (owner_id, created_at desc);
create index analysis_subject_date on public.topic_analysis_runs (owner_id, subject_id, created_at desc);
create index analysis_global_date on public.topic_analysis_runs (created_at desc);
create unique index topic_analysis_active_owner on public.topic_analysis_runs(owner_id) where status = 'analysing';

alter table public.document_chunks add constraint analysis_source_scope unique(owner_id,subject_id,id);
create table public.topic_material_sources (
  owner_id uuid not null,
  subject_id uuid not null,
  topic_id uuid not null,
  chunk_id uuid not null,
  run_id uuid not null,
  primary key (topic_id,chunk_id),
  foreign key (owner_id,subject_id,topic_id) references public.topics(owner_id,subject_id,id) on delete cascade,
  foreign key (owner_id,subject_id,chunk_id) references public.document_chunks(owner_id,subject_id,id) on delete cascade,
  foreign key (owner_id,subject_id,run_id) references public.topic_analysis_runs(owner_id,subject_id,id) on delete cascade
);

alter table public.topic_analysis_runs enable row level security;
alter table public.topic_material_sources enable row level security;
revoke all on public.topic_analysis_runs,public.topic_material_sources from public,anon,authenticated;
grant select (id,owner_id,subject_id,selection_hash,document_count,source_ids,status,draft,usage,failure,created_at,confirmed_at)
on public.topic_analysis_runs to authenticated;
grant select on public.topic_material_sources to authenticated;
create policy own_analysis on public.topic_analysis_runs for select to authenticated using (owner_id=(select auth.uid()));
create policy own_topic_sources on public.topic_material_sources for select to authenticated using (owner_id=(select auth.uid()));

create function public.reserve_topic_analysis(p_subject uuid,p_hash text,p_sources uuid[],p_repeat boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid := auth.uid(); r public.topic_analysis_runs%rowtype; nd integer; nc integer; chars integer;
begin
  if u is null or not exists(select from public.subjects where owner_id=u and id=p_subject and archived_at is null)
    then return jsonb_build_object('state','missing'); end if;
  if cardinality(p_sources) is null or cardinality(p_sources) not between 1 and 18 then
    return jsonb_build_object('state','invalid'); end if;
  select count(distinct d.id), count(*), coalesce(sum(char_length(c.content)),0) into nd,nc,chars
  from public.document_chunks c join public.documents d on d.id=c.document_id
  where c.id=any(p_sources) and c.owner_id=u and c.subject_id=p_subject and d.status='ready';
  if nd not between 1 and 3 or nc <> cardinality(p_sources) or chars > 14000 then
    return jsonb_build_object('state','invalid'); end if;

  perform pg_catalog.pg_advisory_xact_lock(3494382, 303);
  update public.topic_analysis_runs set status='failed',failure='interrupted'
    where owner_id=u and status='analysing' and created_at < now()-interval '3 minutes';
  select * into r from public.topic_analysis_runs where owner_id=u and status='analysing' limit 1;
  if found then return jsonb_build_object('state','busy'); end if;
  if not coalesce(p_repeat,false) then
    select * into r from public.topic_analysis_runs
    where owner_id=u and subject_id=p_subject and selection_hash=p_hash
    order by created_at desc,id limit 1;
    if found then return jsonb_build_object('state','existing','id',r.id); end if;
  end if;
  if exists(select from public.topic_analysis_runs where owner_id=u and created_at > now()-interval '1 minute')
    or (select count(*) from public.topic_analysis_runs where owner_id=u and created_at > now()-interval '24 hours') >= 3
    or (select count(*) from public.topic_analysis_runs where created_at > now()-interval '24 hours') >= 20
    or (select count(*) from public.topic_analysis_runs where status='analysing' and created_at > now()-interval '3 minutes') >= 2
    then return jsonb_build_object('state','limit'); end if;

  insert into public.topic_analysis_runs(owner_id,subject_id,selection_hash,document_count,source_ids)
  values(u,p_subject,p_hash,nd,p_sources) returning * into r;
  return jsonb_build_object('state','reserved','id',r.id,'reservation',r.reservation);
end;
$$;

create function public.finish_topic_analysis(p_run uuid,p_reservation uuid,p_draft jsonb,p_usage jsonb,p_failure text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  update public.topic_analysis_runs set status=case when p_draft is null then 'failed' else 'review' end,
    draft=p_draft,usage=p_usage,failure=p_failure
  where id=p_run and owner_id=auth.uid() and reservation=p_reservation and status='analysing'
    and created_at > now()-interval '3 minutes';
  return found;
end;
$$;

create function public.confirm_topic_analysis(p_run uuid,p_subject uuid,p_topics jsonb,p_edges jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
declare u uuid := auth.uid(); r public.topic_analysis_runs%rowtype;
  item jsonb; original jsonb; ref uuid; tid uuid; sid uuid; target uuid;
  mapped jsonb := '{}'::jsonb; new_ids uuid[] := '{}'; kind text; key text;
begin
  select * into r from public.topic_analysis_runs where id=p_run and owner_id=u and subject_id=p_subject for update;
  if not found then return false; end if;
  if r.status='confirmed' then return true; end if;
  if r.status <> 'review' or not exists(select from public.subjects where owner_id=u and id=p_subject and archived_at is null) then return false; end if;
  if jsonb_typeof(p_topics) is distinct from 'array' or jsonb_typeof(p_edges) is distinct from 'array'
    or jsonb_array_length(p_topics) not between 1 and 8 or jsonb_array_length(p_edges)>12 then
    raise exception 'Invalid topic selection' using errcode='23514';
  end if;
  for item in select value from jsonb_array_elements(p_topics) loop
    key := item->>'key';
    select value into original from jsonb_array_elements(r.draft->'topics') where value->>'key'=key;
    if not found or mapped ? key or jsonb_array_length(original->'sources') not between 1 and 4 then
      raise exception 'Invalid topic selection' using errcode='23514';
    end if;
    if item->>'mergeInto' is not null then
      tid := (mapped->>(item->>'mergeInto'))::uuid;
      if tid is null then raise exception 'Select an earlier suggestion as the merge target' using errcode='23514'; end if;
    elsif item->>'target' is not null then
      select id into tid from public.topics where owner_id=u and subject_id=p_subject and id=(item->>'target')::uuid;
      if not found then raise exception 'Invalid existing topic' using errcode='23514'; end if;
    else
      insert into public.topics(owner_id,subject_id,title,summary,objectives,difficulty)
      values(u,p_subject,btrim(item->>'title'),item->>'summary',item->>'objectives',(original->>'difficulty')::smallint)
      returning id into tid;
      new_ids := array_append(new_ids,tid);
    end if;
    mapped := mapped || jsonb_build_object(key,tid);
    for ref in select value::uuid from jsonb_array_elements_text(original->'sources') loop
      if not (ref=any(r.source_ids)) then raise exception 'Invalid source' using errcode='23514'; end if;
      insert into public.topic_material_sources(owner_id,subject_id,topic_id,chunk_id,run_id)
        select u,p_subject,tid,c.id,r.id from public.document_chunks c join public.documents d on d.id=c.document_id
        where c.id=ref and c.owner_id=u and c.subject_id=p_subject and d.status='ready'
        on conflict (topic_id,chunk_id) do update set chunk_id=excluded.chunk_id;
      if not found then raise exception 'Source unavailable' using errcode='23514'; end if;
    end loop;
  end loop;

  for item in select value from jsonb_array_elements(p_edges) loop
    sid := (mapped->>(item->>'source'))::uuid;
    target := (mapped->>(item->>'target'))::uuid;
    kind := item->>'kind';
    if sid is null or target is null or sid=target or kind is null or kind not in ('prerequisite','related','parent') then
      raise exception 'Invalid relationship' using errcode='23514';
    end if;
    if kind='parent' then
      update public.topics set parent_id=sid where owner_id=u and subject_id=p_subject and id=target and target=any(new_ids) and parent_id is null;
      if not found then raise exception 'Choose one parent for a new topic' using errcode='23514'; end if;
    else
      insert into public.topic_edges(owner_id,subject_id,source_id,target_id,kind)
        values(u,p_subject,sid,target,kind);
    end if;
  end loop;
  update public.topic_analysis_runs set status='confirmed',confirmed_at=now() where id=r.id;
  return true;
end;
$$;

revoke all on function public.reserve_topic_analysis(uuid,text,uuid[],boolean),public.finish_topic_analysis(uuid,uuid,jsonb,jsonb,text),
  public.confirm_topic_analysis(uuid,uuid,jsonb,jsonb) from public,anon;
grant execute on function public.reserve_topic_analysis(uuid,text,uuid[],boolean),public.finish_topic_analysis(uuid,uuid,jsonb,jsonb,text),
  public.confirm_topic_analysis(uuid,uuid,jsonb,jsonb) to authenticated;
commit;
