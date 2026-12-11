# Setup guide

This guide sets up Studyspace for local development. The demo works with no configuration; personal accounts need a Supabase project.

## Prerequisites

- **Node.js 22.13 or later** (the project's minimum). Node.js 24 LTS is recommended.
- **Git**.
- For personal accounts: a **Supabase** project (the free tier is enough for development).
- Optional, for AI features: a **Fireworks AI** API key. Without one, everything except topic analysis, generation and written-answer marking still works.
- Optional, for the database and account browser tests: **Docker**.

## Get the code

Until the production merge, development happens on the `handover/milestone-3c` branch.

```powershell
git clone --branch handover/milestone-3c https://github.com/cyeeezz/studyspace.git
cd studyspace
npm ci
```

If PowerShell blocks npm scripts, use `npm.cmd` (for example `npm.cmd ci`) instead of changing the execution policy.

## Run the demo

```powershell
npm run dev
```

Open `http://localhost:3000/demo`. The demo uses only browser storage and needs no environment variables.

## Environment variables

Copy the example file to the ignored `.env.local` and fill in your own values. Never commit `.env.local`.

```powershell
Copy-Item .env.example .env.local
```

| Variable | Where | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Browser and server | Supabase project URL (Supabase → Connect) |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Browser and server | Supabase publishable key (`sb_publishable_…`) |
| `STUDYSPACE_AUTH_ORIGIN` | Server | Origin used in auth emails; omit for `http://localhost:3000` |
| `FIREWORKS_API_KEY` | Server only | Inference API key; never prefix with `NEXT_PUBLIC_` |
| `FIREWORKS_MODEL` | Server only | Model id, for example `accounts/fireworks/models/glm-5p3-flash` |
| `STUDYSPACE_TOPIC_ANALYSIS_ENABLED` | Server only | Set to `1` to enable all AI features (analysis, generation and marking). Leave blank to keep paid requests off. |
| `STUDYSPACE_ALLOW_CLOUD_LOOPBACK` | Server only | Cloud development only; leave unset on Windows and in production |

Example `.env.local` (placeholders only):

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY
STUDYSPACE_AUTH_ORIGIN=http://localhost:3000
FIREWORKS_API_KEY=YOUR_PRIVATE_FIREWORKS_API_KEY
FIREWORKS_MODEL=accounts/fireworks/models/glm-5p3-flash
STUDYSPACE_TOPIC_ANALYSIS_ENABLED=0
```

Restart the development server after changing environment values.

## Supabase

### Database migrations

> Apply migrations only to a **new, empty** Supabase project. Do not re-run them on a database that already has them; the existing development project already has all nine. To check an existing project, use the read-only `supabase/tests/hosted_schema_verification.sql` instead.

In **Supabase → SQL Editor → New query**, paste each file from `supabase/migrations` in this order, run it once and expect "Success. No rows returned":

1. `20261210000100_personal_workspace.sql`: profiles, preferences, subjects, exams, topics, topic links
2. `20261211000100_private_materials.sql`: documents, chunks, private `study-materials` Storage bucket
3. `20261211000200_topic_analysis.sql`: analysis runs and confirmed source links
4. `20261211000300_topic_analysis_allowance.sql`: per-account allowances
5. `20261212000100_learning_resources.sql`: notes, flashcards, versions, citations, sessions, reviews
6. `20261213000100_assessments.sql`: quizzes, diagnostics, private answer keys, attempts, answers
7. `20261214000100_written_marking.sql`: criterion-level written marking
8. `20261215000100_partial_credit.sql`: multiple-select partial credit
9. `20261216000100_study_plan.sql`: study plan and planned sessions

### Authentication

1. **Authentication → URL Configuration.**
   - Set **Site URL** to the origin you use, for example `http://localhost:3000`.
   - Add `http://localhost:3000/auth/confirm` to **Redirect URLs**, keeping any existing entries you still need.
2. **Authentication → Sign In / Providers → Email.** Keep email sign-in and **Confirm email** enabled.
3. Keep the default **Confirm signup** and **Reset password** email templates. Their links return a PKCE code to `/auth/confirm`.

Use the literal `localhost` host consistently, and open confirmation and recovery links in the same browser you started from.

## Run with accounts

```powershell
npm run dev
```

Open `http://localhost:3000` to register or sign in. Signed-in visitors go straight to their personal Home. `npm run build` followed by `npm start` runs the production build locally.

## Tests

```powershell
npm run lint
npm run typecheck
npm test
npm run build
```

`npm test` runs the Vitest unit and flow tests with mocked inference. They never contact the AI provider.

Browser tests (Playwright) for the demo:

```powershell
npx playwright install chromium
npm run test:e2e
```

Without the account fixture, the personal-workspace browser tests are skipped.

### Database and account tests (disposable only)

The database suites and the personal-workspace browser tests run against a **disposable** local PostgreSQL and PostgREST fixture with mocked Auth and inference. Follow [the database test instructions](../supabase/tests/README.md), then run the browser tests on a credential-free build:

```sh
npm run build
STUDYSPACE_MOCK_AUTH=1 STUDYSPACE_TEST_POSTGREST=1 STUDYSPACE_TEST_ANALYSIS=1 npm run test:e2e
```

In PowerShell, set the variables first, for example `$env:STUDYSPACE_MOCK_AUTH = '1'`. Never point these fixtures at a hosted project. Use a fresh fixture database for each run.

`npm run ai:smoke` makes one real request and can spend credits; run it only with approval.

## Common problems

| Problem | What to do |
| --- | --- |
| `npm` is blocked in PowerShell | Use `npm.cmd` |
| Sign-in or confirmation link fails | Open it in the same browser and on the same host (`localhost`) that started the request, and request a new link if it was reused |
| Redirected to sign-in with "unavailable" | Supabase variables are missing; check `.env.local` and restart |
| AI buttons report that generation is unavailable | Set `FIREWORKS_API_KEY`, `FIREWORKS_MODEL` and `STUDYSPACE_TOPIC_ANALYSIS_ENABLED=1` on the server, or keep them off deliberately |
| A PDF is rejected as having no text | It is scanned; use a digital copy or paste the text |
| Port 3000 is already in use | Stop the other server, or run `npm run dev -- --port 3001` and update the Supabase redirect URL to match |
| Old demo progress looks odd | **Profile → Reset demo changes** |
