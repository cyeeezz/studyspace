-- Milestone 5B: persisted adaptive study plan. Additive only: two owner-scoped tables and five functions.
-- Students can read their own plan; every write goes through the functions below. Session status is derived here
-- from the student's own saved study records, so a client cannot mark a session complete.
begin;

create table public.study_plans (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  revision integer not null default 0 check (revision >= 0),
  inputs_hash text check (inputs_hash ~ '^[a-f0-9]{64}$'),
  parts jsonb check (parts is null or octet_length(parts::text) <= 2048),
  summary jsonb check (summary is null or octet_length(summary::text) <= 8000),
  horizon_start date,
  horizon_end date,
  generated_at timestamptz
);

create table public.planned_sessions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  subject_id uuid not null,
  topic_id uuid not null,
  scheduled_date date not null,
  minutes smallint not null check (minutes between 5 and 240),
  activities text[] not null check (cardinality(activities) between 1 and 3 and activities <@ array['notes','flashcards','quiz']),
  done text[] not null default '{}' check (done <@ array['notes','flashcards','quiz']),
  status text not null default 'planned' check (status in ('planned','in_progress','completed','skipped','missed')),
  pinned boolean not null default false,
  reason text not null check (char_length(reason) between 1 and 240),
  detail text check (detail is null or char_length(detail) <= 600),
  plan_revision integer not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  foreign key (owner_id, subject_id, topic_id) references public.topics(owner_id, subject_id, id) on delete cascade
);
-- One live session per topic per day: refreshing or regenerating cannot create a duplicate.
create unique index planned_sessions_live on public.planned_sessions (owner_id, topic_id, scheduled_date) where status in ('planned','in_progress');
create index planned_sessions_owner_date on public.planned_sessions (owner_id, scheduled_date);

alter table public.study_plans enable row level security;
alter table public.planned_sessions enable row level security;
revoke all on public.study_plans, public.planned_sessions from public, anon, authenticated;
grant select on public.study_plans, public.planned_sessions to authenticated;
create policy select_own on public.study_plans for select to authenticated using ((select auth.uid()) = owner_id);
create policy select_own on public.planned_sessions for select to authenticated using ((select auth.uid()) = owner_id);

-- The student's calendar day, from the profile time zone (UTC if none).
create function studyspace_private.local_today(u uuid) returns date
language sql stable security definer set search_path = '' as $$
  select (now() at time zone coalesce((select p.timezone from public.profiles p where p.owner_id = u), 'UTC'))::date
$$;

-- Evidence-based status. An activity counts once the student has, since the session was created, completed a
-- notes or flashcard session for the topic, or submitted an attempt on a quiz linked to the topic (from Guided or
-- Free study alike). Opening a session changes nothing. Past sessions with no evidence become missed.
create function studyspace_private.sync_plan(u uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare today date := studyspace_private.local_today(u);
begin
  with evidence as (
    select s.id, array(
      select a from unnest(s.activities) a where
        (a in ('notes','flashcards') and exists (select 1 from public.resource_sessions r
          where r.owner_id = u and r.topic_id = s.topic_id and r.kind = a and r.completed_at >= s.created_at))
        or (a = 'quiz' and exists (select 1 from public.assessment_attempts t
          join public.assessment_topics x on x.assessment_id = t.assessment_id and x.topic_id = s.topic_id
          join public.assessments q on q.id = t.assessment_id and q.kind = 'quiz'
          where t.owner_id = u and t.submitted_at >= s.created_at))
      order by array_position(s.activities, a)) as done
    from public.planned_sessions s
    where s.owner_id = u and s.status in ('planned','in_progress','missed')
  )
  update public.planned_sessions s set done = e.done,
    status = case when cardinality(e.done) = cardinality(s.activities) then 'completed' when cardinality(e.done) > 0 then 'in_progress' else s.status end,
    completed_at = case when cardinality(e.done) = cardinality(s.activities) then now() else null end,
    updated_at = now()
  from evidence e
  where s.id = e.id and s.done is distinct from e.done;
  update public.planned_sessions set status = 'missed', updated_at = now()
    where owner_id = u and status = 'planned' and scheduled_date < today;
end
$$;

create function public.sync_study_plan() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  perform studyspace_private.sync_plan(auth.uid());
end
$$;

-- Replaces the automatically planned sessions from today onwards. Completed, in-progress, skipped, missed and
-- moved (pinned) sessions are kept. Idempotent: the same inputs hash is a no-op, and the live-session index
-- prevents duplicates. A stale revision is refused so two concurrent refreshes cannot both apply.
create function public.save_study_plan(p_revision integer, p_hash text, p_parts jsonb, p_summary jsonb, p_start date, p_end date, p_sessions jsonb, p_force boolean default false)
returns integer
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); r integer; h text; today date;
begin
  if u is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  today := studyspace_private.local_today(u);
  if p_start is distinct from today or p_end < p_start or p_end > p_start + 13 or p_hash !~ '^[a-f0-9]{64}$'
     or jsonb_typeof(p_sessions) <> 'array' or jsonb_array_length(p_sessions) > 120 then
    raise exception 'Invalid plan' using errcode = '22023';
  end if;
  perform studyspace_private.sync_plan(u);
  insert into public.study_plans (owner_id) values (u) on conflict (owner_id) do nothing;
  select revision, inputs_hash into r, h from public.study_plans where owner_id = u for update;
  if r <> p_revision then raise exception 'Plan changed' using errcode = '40001'; end if;
  if h = p_hash and not p_force then return r; end if;
  delete from public.planned_sessions where owner_id = u and status = 'planned' and not pinned and scheduled_date >= p_start;
  insert into public.planned_sessions (owner_id, subject_id, topic_id, scheduled_date, minutes, activities, reason, detail, plan_revision)
    select u, (s->>'subject')::uuid, (s->>'topic')::uuid, (s->>'date')::date, (s->>'minutes')::smallint,
      array(select jsonb_array_elements_text(s->'activities')), left(s->>'reason', 240), nullif(left(s->>'detail', 600), ''), r + 1
    from jsonb_array_elements(p_sessions) s
    where (s->>'date')::date between p_start and p_end
    on conflict (owner_id, topic_id, scheduled_date) where status in ('planned','in_progress') do nothing;
  update public.study_plans set revision = r + 1, inputs_hash = p_hash, parts = p_parts, summary = p_summary,
    horizon_start = p_start, horizon_end = p_end, generated_at = now() where owner_id = u;
  return r + 1;
end
$$;

-- A student may move a planned or missed session to a day from today up to 60 days ahead. The session is then
-- pinned: automatic replanning keeps it and plans around it.
create function public.move_planned_session(p_id uuid, p_date date) returns void
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); today date;
begin
  if u is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  today := studyspace_private.local_today(u);
  if p_date is null or p_date < today or p_date > today + 60 then raise exception 'Choose a date from today onwards' using errcode = '22023'; end if;
  update public.planned_sessions set scheduled_date = p_date, pinned = true, status = 'planned', updated_at = now()
    where id = p_id and owner_id = u and status in ('planned','missed');
  if not found then raise exception 'Session unavailable' using errcode = 'P0002'; end if;
end
$$;

create function public.skip_planned_session(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid();
begin
  if u is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  update public.planned_sessions set status = 'skipped', pinned = false, updated_at = now()
    where id = p_id and owner_id = u and status in ('planned','missed');
  if not found then raise exception 'Session unavailable' using errcode = 'P0002'; end if;
end
$$;

revoke all on function studyspace_private.local_today(uuid), studyspace_private.sync_plan(uuid) from public;
revoke all on function public.sync_study_plan(), public.save_study_plan(integer, text, jsonb, jsonb, date, date, jsonb, boolean),
  public.move_planned_session(uuid, date), public.skip_planned_session(uuid) from public, anon;
grant execute on function public.sync_study_plan(), public.save_study_plan(integer, text, jsonb, jsonb, date, date, jsonb, boolean),
  public.move_planned_session(uuid, date), public.skip_planned_session(uuid) to authenticated;

commit;
