-- Hosted Milestone 4A probe: read-only inventory plus Account B's denial against Account A's learning resources.
-- Paste into Supabase SQL Editor as one query, after replacing the two email placeholders. Every probe runs inside a
-- block that is rolled back at the end, so nothing is changed even if a check fails. Nothing here calls the AI service.
create temp table if not exists probe_results (n serial, check_name text, expected text, actual text);
truncate probe_results;

do $$
declare
  a uuid := (select id from auth.users where email = 'ACCOUNT_A_EMAIL');
  b uuid := (select id from auth.users where email = 'ACCOUNT_B_EMAIL');
  notes_res uuid; notes_ver integer; deck uuid; card uuid; run uuid;
  r text[] := '{}'; v text; t text;
begin
  if a is null or b is null or a = b then raise exception 'Set both email placeholders to two different existing accounts.'; end if;
  select id, current_version into notes_res, notes_ver from public.resources where owner_id = a and kind = 'notes' limit 1;
  select id into deck from public.resources where owner_id = a and kind = 'flashcards' limit 1;
  select id into card from public.flashcards where owner_id = a and archived_at is null limit 1;
  select id into run from public.resource_generation_runs where owner_id = a order by created_at desc limit 1;

  -- Inventory (read-only).
  foreach t in array array['resources','resource_versions','flashcards','resource_citations','resource_generation_runs','resource_sessions','card_reviews'] loop
    r := r || array['RLS enabled: ' || t, 'true', (select relrowsecurity::text from pg_class where oid = ('public.' || t)::regclass)];
    r := r || array['Policies on ' || t, 'own_' || t || ' SELECT authenticated',
      (select coalesce(string_agg(policyname || ' ' || cmd || ' ' || array_to_string(roles, ','), '; '), 'none') from pg_policies where schemaname = 'public' and tablename = t)];
    r := r || array['Write grants to anon/authenticated on ' || t, 'none',
      (select coalesce(string_agg(grantee || ' ' || privilege_type, ', '), 'none') from information_schema.role_table_grants
        where table_schema = 'public' and table_name = t and grantee in ('anon','authenticated','PUBLIC') and privilege_type <> 'SELECT')];
  end loop;
  r := r || array['anon can execute save_resource_notes', 'false', has_function_privilege('anon', 'public.save_resource_notes(uuid,integer,text)', 'execute')::text];
  r := r || array['anon can execute reserve_resource_generation', 'false', has_function_privilege('anon', 'public.reserve_resource_generation(uuid,uuid,text,text,uuid[],boolean)', 'execute')::text];

  begin
    -- Positive control: Account A sees its own rows.
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    r := r || array['A reads own resources', '> 0', (select count(*)::text from public.resources)];
    r := r || array['A reads own flashcards', '> 0', (select count(*)::text from public.flashcards)];
    execute 'reset role';

    -- Account B against A's rows.
    perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    foreach t in array array['resources','resource_versions','flashcards','resource_citations','resource_generation_runs','resource_sessions','card_reviews'] loop
      execute format('select count(*)::text from public.%I where owner_id = $1', t) into v using a;
      r := r || array['B reads A''s ' || t, '0', v];
    end loop;
    begin
      insert into public.resources(owner_id, subject_id, topic_id, kind, title) select owner_id, subject_id, topic_id, 'notes', 'probe' from public.resources limit 1;
      v := 'insert allowed';
    exception when insufficient_privilege then v := 'denied'; end;
    r := r || array['B inserts directly into resources', 'denied', v];
    begin
      update public.flashcards set front = 'probe' where id = card; v := 'update allowed';
    exception when insufficient_privilege then v := 'denied'; end;
    r := r || array['B updates A''s flashcard directly', 'denied', v];
    r := r || array['B save_resource_notes on A''s notes', 'null', coalesce(public.save_resource_notes(notes_res, notes_ver, 'probe')::text, 'null')];
    r := r || array['B save_flashcard on A''s deck', 'null', coalesce(public.save_flashcard(deck, null, 'probe', 'probe')::text, 'null')];
    r := r || array['B archive_flashcard on A''s card', 'null', coalesce(public.archive_flashcard(card)::text, 'null')];
    r := r || array['B start_resource_session on A''s deck', 'null', coalesce(public.start_resource_session(deck)::text, 'null')];
    r := r || array['B apply_resource_draft on A''s latest run', 'null', coalesce(public.apply_resource_draft(run)::text, 'null')];
    r := r || array['B discard_resource_draft on A''s latest run', 'null', coalesce(public.discard_resource_draft(run)::text, 'null')];
    execute 'reset role';
    raise exception using errcode = 'P0001', message = 'probe_rollback';
  exception when raise_exception then
    if sqlerrm <> 'probe_rollback' then raise; end if;
  end;

  for i in 1 .. array_length(r, 1) / 3 loop
    insert into probe_results(check_name, expected, actual) values (r[i*3-2], r[i*3-1], r[i*3]);
  end loop;
end $$;

select check_name, expected, actual from probe_results order by n;
