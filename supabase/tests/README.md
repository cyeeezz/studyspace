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

`supabase/tests/relationship_editing.sql` needs no new migration: it checks the knowledge-map edit rules (remove then add to reverse, a cycle inside one insert, duplicates, self-links, cross-subject and cross-account access) and rolls back.

For Milestone 5A, apply `supabase/migrations/20261215000100_partial_credit.sql` and run `supabase/tests/partial_credit.sql`, which checks the partial-credit formula, rounding, invalid keys and unchanged all-or-nothing marking for older questions.

## Personal-workspace browser tests on Windows

These tests use a throwaway local database and REST API in Docker and a mocked sign-in. They never contact the hosted Supabase project. Six of the ten run without Docker (`$env:STUDYSPACE_MOCK_AUTH='1'; npx playwright test tests/account-mock.spec.ts`); the other four need the steps below.

1. Install and start **Docker Desktop**.
2. Use a separate clone, which has no `.env.local`, so the tests cannot reach your real project:
   ```powershell
   cd C:\Users\meeke
   git clone --branch handover/milestone-3c https://github.com/cyeeezz/studyspace.git studyspace-tests
   cd studyspace-tests
   npm.cmd ci
   npx playwright install chromium
   ```
3. Start the disposable database and REST API, and load the schema:
   ```powershell
   docker network create studyspace-test
   docker run -d --name studyspace-test-pg --network studyspace-test -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17-alpine
   docker exec studyspace-test-pg pg_isready -U postgres   # repeat until it says "accepting connections"
   docker cp supabase studyspace-test-pg:/supabase
   docker exec studyspace-test-pg psql -U postgres -v ON_ERROR_STOP=1 -f /supabase/tests/local_auth_fixture.sql
   docker exec studyspace-test-pg psql -U postgres -v ON_ERROR_STOP=1 -f /supabase/tests/local_storage_fixture.sql
   Get-ChildItem supabase\migrations\*.sql | Sort-Object Name | ForEach-Object { docker exec studyspace-test-pg psql -U postgres -v ON_ERROR_STOP=1 -f "/supabase/migrations/$($_.Name)" }
   docker run -d --name studyspace-test-api --network studyspace-test -p 127.0.0.1:3118:3000 -e PGRST_DB_URI=postgres://authenticator@studyspace-test-pg/postgres -e PGRST_DB_ANON_ROLE=anon -e PGRST_JWT_SECRET=studyspace-local-fixture-signing-key-32 postgrest/postgrest:v12.2.12
   ```
4. Build and run the tests (mocked inference, no credits):
   ```powershell
   npm.cmd run build
   $env:STUDYSPACE_MOCK_AUTH='1'; $env:STUDYSPACE_TEST_POSTGREST='1'; $env:STUDYSPACE_TEST_ANALYSIS='1'
   npx playwright test tests/account-mock.spec.ts
   ```
5. Remove everything afterwards: `docker rm -f studyspace-test-api studyspace-test-pg; docker network rm studyspace-test`. Use a fresh database (repeat step 3) for each full run.

`supabase/tests/study_plan.sql` (after migration 9) checks the plan tables: no direct writes, idempotent saves, stale and shifted plans refused, completion only from recorded evidence, missed and moved sessions, skipping, and cross-account isolation. It rolls back.

## Verifying the hosted project (read-only)

`supabase/tests/hosted_schema_verification.sql` checks that migrations 1–9 are all present in the hosted project: tables and columns, functions and their signatures, RLS and policies, indexes, constraints and triggers, table, column and function permissions, the private `study-materials` Storage bucket, the study plan structures and partial credit. It only reads the system catalogues and `storage.buckets`, so it changes nothing. Open the Supabase SQL Editor, paste the whole file, run it once, and read the first row (the summary) followed by one row per check with expected, actual and PASS or FAIL. The expected values come from a disposable database built from the nine migration files in order; after a schema change, regenerate them the same way. Never rerun a migration because it is missing from the SQL Editor's saved queries: that list is not the migration history.

`supabase/tests/hosted_plan_probe.sql` checks study plan isolation on the hosted project with ordinary permissions: after replacing the two email placeholders (A: an account with topics; B: another account), it adds one synthetic session for A, confirms A can read it but not complete it directly, B cannot read, move, skip, complete, delete or plan on A's data, and a signed-out user is denied, then rolls everything back. Every row should read PASS. It has been run locally (14 PASS), not yet on the hosted project.

`supabase/corrections/revoke_anon_function_execute.sql` is a conditional correction, not a migration: apply it (with approval) only if the hosted verification reports that the anonymous role can call Studyspace functions. Every migration already revokes that permission explicitly, so it is expected to be unnecessary.
