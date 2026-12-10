-- Only for a fresh disposable PostgreSQL instance. This models the roles,
-- Auth foreign key and JWT-claim lookup used by hosted Supabase.
create role anon nologin;
create role authenticated nologin;
create role authenticator login noinherit;
grant anon, authenticated to authenticator;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable set search_path = '' as $$
  select (nullif(pg_catalog.current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
$$;
grant usage on schema auth to anon, authenticated;
insert into auth.users values ('68a9f953-466d-420f-ac99-dd4496631221'), ('10f5f5a7-ef32-465c-b90b-b654eb8143cc');
