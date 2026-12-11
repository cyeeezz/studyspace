-- Additive: per-account analysis allowance, precise failure codes, and limit details.
-- Keeps every existing limit: 3 per account per rolling 24 hours by default, 20 globally,
-- a 60-second cooldown, one active analysis per account and two globally.
begin;

-- A designated development account may be granted up to 10 analyses per rolling 24 hours.
-- RLS is enabled with no policies and all privileges are revoked, so only the SQL editor
-- (or the service role) can grant an allowance. Users cannot read or change their own.
create table public.topic_analysis_allowances (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  daily_limit integer not null check (daily_limit between 1 and 10),
  note text check (char_length(note) <= 200),
  created_at timestamptz not null default now()
);
alter table public.topic_analysis_allowances enable row level security;
revoke all on public.topic_analysis_allowances from public, anon, authenticated;

-- 'not_sent' marks a reservation the server can prove never reached the provider; it does not
-- count towards the daily or global allowance (the cooldown still applies). The other new codes
-- only make an existing 'invalid' failure more specific.
alter table public.topic_analysis_runs drop constraint topic_analysis_runs_failure_check;
alter table public.topic_analysis_runs add constraint topic_analysis_runs_failure_check
  check (failure in ('invalid','unavailable','rate_limit','interrupted','truncated','invalid_json','schema','sources','not_sent'));

create or replace function public.reserve_topic_analysis(p_subject uuid,p_hash text,p_sources uuid[],p_repeat boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid := auth.uid(); r public.topic_analysis_runs%rowtype; nd integer; nc integer; chars integer;
  lim integer; used integer; last_at timestamptz; avail timestamptz;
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

  select max(created_at) into last_at from public.topic_analysis_runs where owner_id=u and created_at > now()-interval '1 minute';
  if last_at is not null then
    return jsonb_build_object('state','limit','reason','cooldown','available_at',last_at+interval '1 minute'); end if;
  lim := coalesce((select daily_limit from public.topic_analysis_allowances where owner_id=u), 3);
  select count(*) into used from public.topic_analysis_runs
    where owner_id=u and created_at > now()-interval '24 hours' and failure is distinct from 'not_sent';
  if used >= lim then
    -- The next slot opens when the lim-th most recent counted run leaves the 24-hour window.
    select created_at+interval '24 hours' into avail from public.topic_analysis_runs
      where owner_id=u and created_at > now()-interval '24 hours' and failure is distinct from 'not_sent'
      order by created_at desc offset lim-1 limit 1;
    return jsonb_build_object('state','limit','reason','daily','available_at',avail); end if;
  if (select count(*) from public.topic_analysis_runs where created_at > now()-interval '24 hours' and failure is distinct from 'not_sent') >= 20 then
    select created_at+interval '24 hours' into avail from public.topic_analysis_runs
      where created_at > now()-interval '24 hours' and failure is distinct from 'not_sent'
      order by created_at desc offset 19 limit 1;
    return jsonb_build_object('state','limit','reason','global','available_at',avail); end if;
  if (select count(*) from public.topic_analysis_runs where status='analysing' and created_at > now()-interval '3 minutes') >= 2 then
    return jsonb_build_object('state','limit','reason','busy'); end if;

  insert into public.topic_analysis_runs(owner_id,subject_id,selection_hash,document_count,source_ids)
  values(u,p_subject,p_hash,nd,p_sources) returning * into r;
  return jsonb_build_object('state','reserved','id',r.id,'reservation',r.reservation);
end;
$$;

-- Read-only summary of the caller's own allowance, for showing remaining analyses.
create function public.topic_analysis_allowance()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid := auth.uid(); lim integer; used integer; avail timestamptz;
begin
  if u is null then return null; end if;
  lim := coalesce((select daily_limit from public.topic_analysis_allowances where owner_id=u), 3);
  select count(*) into used from public.topic_analysis_runs
    where owner_id=u and created_at > now()-interval '24 hours' and failure is distinct from 'not_sent';
  if used >= lim then
    select created_at+interval '24 hours' into avail from public.topic_analysis_runs
      where owner_id=u and created_at > now()-interval '24 hours' and failure is distinct from 'not_sent'
      order by created_at desc offset lim-1 limit 1;
  end if;
  return jsonb_build_object('limit',lim,'used',least(used,lim),'available_at',avail);
end;
$$;
revoke all on function public.topic_analysis_allowance() from public, anon;
grant execute on function public.topic_analysis_allowance() to authenticated;
commit;
