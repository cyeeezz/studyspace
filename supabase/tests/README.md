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

For milestone 3B, apply `supabase/tests/local_storage_fixture.sql` to the disposable instance after the local Auth fixture. Then apply `supabase/migrations/20261211000100_private_materials.sql` after the personal workspace migration. Run `supabase/tests/private_materials.sql` under `psql -v ON_ERROR_STOP=1`. It rolls back its records and rehearses RLS and Storage object policies on fixture tables. The browser fixture mocks the Storage HTTP API and exercises actual PostgREST metadata/chunk persistence. Set `MATERIAL_SCREENSHOTS` to an absolute directory to capture synthetic materials screens.

For 3C, apply `supabase/migrations/20261211000200_topic_analysis.sql` after the materials migration and run `supabase/tests/topic_analysis.sql`. Use `STUDYSPACE_TEST_ANALYSIS=1` with the Playwright Auth and PostgREST fixture flags to enable the test-only inference fetch mock. This uses fixture credentials and does not send live requests.

For the analysis allowance, apply `supabase/migrations/20261211000300_topic_analysis_allowance.sql` after the topic analysis migration and run `supabase/tests/topic_analysis_allowance.sql`. It checks the default allowance of 3, a development allowance capped at 10, unsent reservations, the cooldown and the global limit of 20, then rolls back.

For Milestone 4A, apply `supabase/migrations/20261212000100_learning_resources.sql` after the allowance migration and run `supabase/tests/learning_resources.sql`. It rehearses generation, review-before-replace regeneration, versioned edits, card editing, sessions with one rating per card, removed sources, generation limits and two-account and anonymous denial, then rolls back. Browser fixtures need this migration applied for the personal Study resource panel.

For hosted 4A verification, `hosted_learning_resources_probe.sql` is run once by the owner in the Supabase SQL Editor after replacing its two email placeholders. It lists RLS, policies and grants, then checks Account B against Account A's resources inside a rolled-back block and returns one table of expected and actual values.

For Milestone 4B, apply `supabase/migrations/20261213000100_assessments.sql` after the learning resources migration and run `supabase/tests/assessments.sql`. It rehearses reservation, coverage and citation rejection, protected answer keys, duplicate reuse, the shared allowance, diagnostic and practice attempts, deterministic marking, retakes, archiving, removed sources and topics, and two-account and anonymous denial, then rolls back.

For hosted 4B verification, `hosted_assessments_probe.sql` is run once by the owner in the Supabase SQL Editor after replacing its two email placeholders. It returns one table of expected and actual values and changes nothing.

For Milestone 4C, apply `supabase/migrations/20261214000100_written_marking.sql` after the assessments migration and run `supabase/tests/written_marking.sql`. It rehearses rule marking, reservation checks, rejected excessive awards, truncation, criterion totals, missing items, single use of a reservation, the per-attempt run limit, the shared allowance and two-account, owner and anonymous write denial, then rolls back.

For hosted 4C verification, `hosted_marking_probe.sql` is run once by the owner in the Supabase SQL Editor after replacing its two email placeholders. It returns one table of expected and actual values and changes nothing.
