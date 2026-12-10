# Disposable database verification

Use this only on a disposable local database. The fixture models the Supabase roles and Auth user foreign key in PostgreSQL. PostgREST validates signed fixture JWTs and applies the real schema, permissions and RLS. The Playwright gateway mocks the Supabase Auth endpoints.

From the application root with Docker running:

```sh
docker run -d --name studyspace-2b-pg -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17-alpine
docker exec studyspace-2b-pg pg_isready -U postgres
docker exec -i studyspace-2b-pg psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/local_auth_fixture.sql
docker exec -i studyspace-2b-pg psql -U postgres -v ON_ERROR_STOP=1 < supabase/migrations/20261210000100_personal_workspace.sql
docker exec -i studyspace-2b-pg psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/personal_workspace.sql
```

On a Linux Docker host, start the loopback-only REST endpoint after the migration:

```sh
fixture_db_ip=$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' studyspace-2b-pg)
docker run -d --name studyspace-2b-api -p 127.0.0.1:3118:3000 \
  -e "PGRST_DB_URI=postgres://authenticator@${fixture_db_ip}/postgres" \
  -e PGRST_DB_ANON_ROLE=anon \
  -e PGRST_JWT_SECRET=studyspace-local-fixture-signing-key-32 \
  postgrest/postgrest:v12.2.12
```

In a checkout without `.env.local` or exported Supabase configuration, run `npm run build` and then `STUDYSPACE_MOCK_AUTH=1 STUDYSPACE_TEST_POSTGREST=1 npm run test:e2e`. Use a fresh fixture database for each full persistence run. The SQL-only checks roll back their synthetic rows. Set `STUDY_SCREENSHOTS` to an absolute output folder to capture the personal screens. Stop the two disposable containers when finished.

Passing these checks verifies the migration and isolation against disposable PostgreSQL. The owner separately completed hosted verification with two development accounts. See the [security report](../../docs/SECURITY_VERIFICATION.md).
