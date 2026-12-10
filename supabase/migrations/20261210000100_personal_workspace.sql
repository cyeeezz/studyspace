begin;

create schema if not exists studyspace_private;
revoke all on schema studyspace_private from public;

create function studyspace_private.valid_timezone(value text) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from pg_catalog.pg_timezone_names where name = value)
$$;
revoke all on function studyspace_private.valid_timezone(text) from public;
grant execute on function studyspace_private.valid_timezone(text) to authenticated;

create table public.profiles (
  owner_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  display_name text not null default '' check (display_name = btrim(display_name) and char_length(display_name) <= 80),
  timezone text not null default 'UTC' check (studyspace_private.valid_timezone(timezone)),
  appearance text not null default 'system' check (appearance in ('system', 'light', 'dark')),
  onboarding_step smallint not null default 1 check (onboarding_step between 1 and 8),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.study_preferences (
  owner_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  weekday_minutes smallint[] not null default array[0,0,0,0,0,0,0]::smallint[]
    check (coalesce(array_dims(weekday_minutes) = '[1:7]', false) and array_position(weekday_minutes, null) is null
      and 0 <= all(weekday_minutes) and 1440 >= all(weekday_minutes)),
  weekly_limit smallint not null default 0 check (weekly_limit between 0 and 10080),
  session_minutes smallint not null default 25 check (session_minutes between 5 and 180),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.subjects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80 and name = btrim(name)),
  colour text not null check (colour in ('blue','lavender','mint','peach','pink','yellow')),
  archived_at timestamptz,
  graph_revision bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, id)
);
create unique index active_subject_names on public.subjects (owner_id, lower(name)) where archived_at is null;

create table public.exams (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  subject_id uuid not null,
  title text not null check (char_length(btrim(title)) between 1 and 100),
  exam_date date not null,
  reminder_date date check (reminder_date <= exam_date),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (owner_id, subject_id) references public.subjects(owner_id, id) on delete cascade
);
create index exams_by_subject on public.exams (owner_id, subject_id, exam_date);

create table public.topics (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  subject_id uuid not null,
  parent_id uuid check (parent_id <> id),
  title text not null check (char_length(btrim(title)) between 1 and 80 and title = btrim(title)),
  summary text not null default '' check (char_length(summary) <= 2000),
  objectives text not null default '' check (char_length(objectives) <= 2000),
  difficulty smallint check (difficulty between 1 and 5),
  origin text not null default 'manual' check (origin = 'manual'),
  position_x double precision check (position_x between -100000 and 100000),
  position_y double precision check (position_y between -100000 and 100000),
  check ((position_x is null) = (position_y is null)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, subject_id, id),
  foreign key (owner_id, subject_id) references public.subjects(owner_id, id) on delete cascade,
  foreign key (owner_id, subject_id, parent_id) references public.topics(owner_id, subject_id, id)
    on delete set null (parent_id)
);
create unique index topic_names on public.topics (owner_id, subject_id, lower(title));
create index topic_parent on public.topics (owner_id, subject_id, parent_id);

create table public.topic_edges (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  subject_id uuid not null,
  source_id uuid not null,
  target_id uuid not null,
  kind text not null check (kind in ('prerequisite','related')),
  origin text not null default 'manual' check (origin = 'manual'),
  created_at timestamptz not null default now(),
  check (source_id <> target_id),
  check (kind <> 'related' or source_id < target_id),
  unique (owner_id, subject_id, source_id, target_id, kind),
  foreign key (owner_id, subject_id, source_id) references public.topics(owner_id, subject_id, id) on delete cascade,
  foreign key (owner_id, subject_id, target_id) references public.topics(owner_id, subject_id, id) on delete cascade
);
create index edge_targets on public.topic_edges (owner_id, subject_id, target_id);

create function studyspace_private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end
$$;

-- Updating one parent row serialises graph writers, even when a transaction
-- uses a fixed snapshot. A concurrent update then refreshes or aborts that snapshot.
create function studyspace_private.validate_graph() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is distinct from new.owner_id then
    raise exception 'Ownership mismatch' using errcode = '42501';
  end if;
  update public.subjects set graph_revision = graph_revision + 1
    where owner_id = new.owner_id and id = new.subject_id;
  if not found then
    raise exception 'Unknown subject' using errcode = '23503';
  end if;
  if tg_table_name = 'topic_edges' then
    if new.kind = 'related' and new.source_id > new.target_id then
      select new.target_id, new.source_id into new.source_id, new.target_id;
    elsif new.kind = 'prerequisite' and exists (
      with recursive reachable(id) as (
        select new.target_id
        union
        select e.target_id from public.topic_edges e join reachable r on e.source_id = r.id
        where e.owner_id = new.owner_id and e.subject_id = new.subject_id and e.kind = 'prerequisite'
      ) select 1 from reachable where id = new.source_id
    ) then
      raise exception 'Prerequisite cycle' using errcode = '23514';
    end if;
  elsif new.parent_id is not null and exists (
    with recursive ancestors(id) as (
      select new.parent_id
      union
      select t.parent_id from public.topics t join ancestors a on t.id = a.id
      where t.owner_id = new.owner_id and t.subject_id = new.subject_id and t.parent_id is not null
    ) select 1 from ancestors where id = new.id
  ) then
    raise exception 'Topic hierarchy cycle' using errcode = '23514';
  end if;
  return new;
end
$$;
revoke all on function studyspace_private.touch_updated_at(), studyspace_private.validate_graph() from public;
create trigger validate_edge before insert on public.topic_edges
  for each row execute function studyspace_private.validate_graph();
create trigger validate_topic_parent before insert or update of parent_id on public.topics
  for each row when (new.parent_id is not null) execute function studyspace_private.validate_graph();

do $$
declare table_name text;
begin
  foreach table_name in array array['profiles','study_preferences','subjects','exams','topics','topic_edges'] loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('revoke all on public.%I from public, anon, authenticated', table_name);
    execute format('grant select on public.%I to authenticated', table_name);
    execute format('create policy select_own on public.%I for select to authenticated using ((select auth.uid()) = owner_id)', table_name);
    execute format('create policy insert_own on public.%I for insert to authenticated with check ((select auth.uid()) = owner_id)', table_name);
    if table_name <> 'topic_edges' then
      execute format('create policy update_own on public.%I for update to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id)', table_name);
      execute format('create trigger touch_updated_at before update on public.%I for each row execute function studyspace_private.touch_updated_at()', table_name);
    end if;
    if table_name in ('exams','topics','topic_edges') then
      execute format('grant delete on public.%I to authenticated', table_name);
      execute format('create policy delete_own on public.%I for delete to authenticated using ((select auth.uid()) = owner_id)', table_name);
    end if;
  end loop;
end
$$;

grant insert (owner_id, display_name, timezone, appearance, onboarding_step),
  update (display_name, timezone, appearance, onboarding_step) on public.profiles to authenticated;
grant insert (owner_id, weekday_minutes, weekly_limit, session_minutes),
  update (weekday_minutes, weekly_limit, session_minutes) on public.study_preferences to authenticated;
grant insert (name, colour), update (name, colour, archived_at) on public.subjects to authenticated;
grant insert (subject_id, title, exam_date, reminder_date),
  update (title, exam_date, reminder_date) on public.exams to authenticated;
grant insert (subject_id, title, summary, objectives, difficulty, parent_id),
  update (title, summary, objectives, difficulty, parent_id, position_x, position_y) on public.topics to authenticated;
grant insert (subject_id, source_id, target_id, kind) on public.topic_edges to authenticated;

commit;
