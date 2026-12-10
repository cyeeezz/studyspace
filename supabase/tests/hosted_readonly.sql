-- Run in the Studyspace development project's SQL Editor after creating records
-- in two dedicated test accounts. Replace the two UUID placeholders only.
-- Read-only. No application records or Auth users are changed.
begin read only;

select set_config('studyspace.verify.account_a', 'REPLACE_WITH_ACCOUNT_A_UUID', true);
select set_config('studyspace.verify.account_b', 'REPLACE_WITH_ACCOUNT_B_UUID', true);

select c.relname as table_name, c.relrowsecurity as rls_enabled, p.cmd, p.roles, p.qual, p.with_check
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
left join pg_policies p on p.schemaname = n.nspname and p.tablename = c.relname
where n.nspname = 'public' and c.relname in
  ('profiles', 'study_preferences', 'subjects', 'exams', 'topics', 'topic_edges')
order by c.relname, p.cmd;

set local role authenticated;
do $$
declare
  account_a uuid := current_setting('studyspace.verify.account_a')::uuid;
  account_b uuid := current_setting('studyspace.verify.account_b')::uuid;
  account uuid;
  table_name text;
  foreign_rows boolean;
begin
  if account_a = account_b then raise exception 'Use two distinct test accounts'; end if;
  foreach account in array array[account_a, account_b] loop
    perform set_config('request.jwt.claim.sub', account::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', account, 'role', 'authenticated')::text, true);
    if current_user <> 'authenticated' or auth.uid() is distinct from account then
      raise exception 'Could not activate the intended account context';
    end if;
    if not exists (select from public.subjects where owner_id = account)
      or not exists (select from public.exams where owner_id = account)
      or not exists (select from public.topics where owner_id = account) then
      raise exception 'Both accounts must have their own subject, exam and topic before running this check';
    end if;
    foreach table_name in array array['profiles','study_preferences','subjects','exams','topics','topic_edges'] loop
      execute format('select exists (select from public.%I where owner_id is distinct from $1)', table_name)
        into foreign_rows using account;
      if foreign_rows then raise exception 'Cross-account read on %', table_name; end if;
    end loop;
  end loop;
end
$$;

set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$
declare
  table_name text;
  visible boolean;
begin
  if current_user <> 'anon' or auth.uid() is not null then raise exception 'Could not activate anonymous context'; end if;
  foreach table_name in array array['profiles','study_preferences','subjects','exams','topics','topic_edges'] loop
    begin
      execute format('select exists (select from public.%I)', table_name) into visible;
      if visible then raise exception 'Anonymous read on %', table_name; end if;
    exception when insufficient_privilege then null;
    end;
  end loop;
end
$$;

rollback;
select 'Read-only owner isolation checks passed. Review the policy list above.' as result;
