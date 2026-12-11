# Studyspace

Studyspace is a study workspace prototype for organising subjects, exploring how topics connect, and practising with notes, flashcards and quizzes. The frontend prototype and Milestones 2A through 2C are accepted. Milestone 3A completed the server inference foundation and its live structured-output check. Studyspace offers a self-contained browser-local demo alongside Supabase authentication and a separate personal workspace.

## What you can try

The five main pages share the coral navigation and support light and dark appearance. Sample resources span Biology, Mathematics, Physics, Computer Science and Psychology. New subjects without resources show an empty state.

- **Home and Calendar** show scheduled study tasks and exams, with guided study links and a sample rescheduling flow.
- **Study** supports guided sessions and free study. Review notes, rate flashcards, submit a quiz and finish assigned activities.
- **Subjects** includes an editable knowledge map with relationship filters, an inspector, drag, pan, zoom and an expanded view.
- **Quizzes** support multiple choice, multiple select, true/false, fill in the blank, short answer, long answer, structured multipart and numerical questions. Free study lets you choose topics, difficulty, formats and Practice or Exam mode. Written answers use model answers and self-assessed rubrics.
- **Profile** shows sample progress and a Monday-first activity heatmap with 3-month, 6-month and 1-year ranges.

## Run the project

Install Node.js 22.13 or later, then open a terminal in the project folder. Run these commands:

```sh
npm ci
npm run dev
```

Open http://localhost:3000. The demo needs no environment variables. In Codex Cloud, use the authenticated preview link for your workspace. Use `npm run build` followed by `npm start` to run the production build locally.

Built with Next.js App Router, React, strict TypeScript, Tailwind CSS, Lucide, React Flow and Recharts. The package lockfile pins dependencies. The Next.js and PostCSS files contain the build configuration.

## Verify changes

```sh
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

In Codex Cloud, when system Chromium is available, run `PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium npm run test:e2e` instead of installing a browser. Playwright uses port 3000 and can reuse a running Studyspace server.

For server inference configuration and the opt-in smoke command, see [inference runtime and smoke test](docs/INFERENCE.md). The routine checks above use no live inference.

## Demo data and next milestones

Progress, subject edits, graph positions, settings and quiz drafts are stored in this browser’s local storage. They survive a refresh in the same browser and origin. **Profile → Reset demo changes** restores the sample data. The demo uses a fixed study date and a finite question bank. Exam answer keys ship in the browser bundle, and written marks are self-assessed. Sample document selections do not process files. Scheduling and historical mastery examples are illustrative.

Personal workspaces save profile preferences, subjects, exams, topics and knowledge maps. Four-stage onboarding can be revisited from Profile, and weekly availability is calculated from the saved daily routine. The demo includes a diagnostic assessment preview. Apply the development migration before using those features. Milestone 3B adds private document preparation. The owner applied the development migration and confirmed a hosted authenticated upload and text extraction. The [materials guide](docs/MATERIALS.md) records limits, processing behaviour and the remaining hosted isolation and cleanup checks. Secure assessment delivery and adaptive scheduling are future stages. See the [development plan](docs/DEVELOPMENT_PLAN.md), [architecture](docs/ARCHITECTURE.md) and [database schema](docs/DATABASE_SCHEMA.md). The environment template contains empty placeholders for later integrations.

## Supabase accounts

Open **Account** in the demo header or visit `/welcome`. The demo remains available on `/` without configuration. The accepted welcome page, sign-in, registration and recovery forms follow the device’s light or dark appearance. Signing in opens a separate personal workspace with its own session and records. New accounts start without sample data. Milestone 2B saves profile, appearance, study preferences, onboarding progress, subjects, exams and topic maps when the database migration is present.

### Configure Codex Cloud

In this chat, open **Edit Environment**. If runtime variables or environment bindings are available, add these names and apply the changes to this chat. Use **Supabase dashboard → Studyspace → Connect** to copy the project URL and its **Publishable key**.

| Variable | Value |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | `Your Supabase project URL from Connect` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | The project's `sb_publishable_…` value from Connect |
| `STUDYSPACE_AUTH_ORIGIN` | Your Cloud preview origin, including `https://` and without a path |

If the binding UI is unavailable, open the Cloud terminal in `/workspace`, run `cp -n .env.example .env.local`, and open the ignored file with `nano .env.local`. Fill those three lines, save with **Ctrl+O**, **Enter**, then exit with **Ctrl+X**. Restart the app after changing environment values. Ask Codex to rebuild and restart the existing Cloud preview after saving. If you started the server yourself, stop it with **Ctrl+C**, run `npm run build`, then `npm start -- --hostname 0.0.0.0 --port 3000`. For local development on your own machine, the origin defaults to `http://localhost:3000`.

### Configure Supabase Auth

1. In **Authentication → URL Configuration**, set **Site URL** to the origin of the app you are testing. Add that exact origin followed by `/auth/confirm` to **Redirect URLs**. If you also develop locally, add `http://localhost:3000/auth/confirm`. Use exact entries and keep existing valid entries you still need.
2. In **Authentication → Sign In / Providers → Email**, keep email sign-in and **Confirm email** enabled. Check that new user signups are allowed.
3. Keep the default **Confirm signup** and **Reset password** templates. New Free-tier projects created from 3 June 2026 cannot edit the template source while using Supabase’s default email provider. The default links return a PKCE authorisation code to `/auth/confirm`, where Studyspace exchanges it for a session. A successful signup confirmation opens the empty personal workspace. A successful recovery confirmation opens `/reset-password`.
4. In a browser that can access the Cloud preview, open `/welcome` and register. Open the confirmation link in the **same browser profile and preview origin**. If your email app opens a different browser, copy the link and paste it into the browser where you registered. Sign out and verify that `/account` returns to sign-in. From sign-in, choose **Forgot your password?**, request a fresh link, open it in the same browser profile, set a new password, then sign out and sign in with it.

Use the newest email link after another request. Supabase Auth verifies the browser’s PKCE cookie. If signup already confirmed your email but the session exchange fails, you can try signing in. For recovery, request a fresh link from the browser you intend to use. The Cloud preview requires Codex access, and the default provider can restrict recipients and send volume. If mail does not arrive, check the recipient’s spam folder and **Authentication → Logs** for delivery restrictions.

Custom SMTP is deferred until a later deployment needs custom templates or broader delivery. The callback still accepts supported `token_hash` links for that setup. [Free-tier template changes](https://supabase.com/changelog/46599-changes-to-email-template-customisation-on-free-tier) · [Supabase PKCE guide](https://supabase.com/docs/guides/auth/sessions/pkce-flow) · [Redirect URL guide](https://supabase.com/docs/guides/auth/redirect-urls)

### Account test fixture

After a credential-free production build, run the browser suite with `STUDYSPACE_MOCK_AUTH=1` to run the separately bound local Auth fixture as well. The fixture checks application behaviour without sending email or contacting Supabase. The owner verified the live default email flow in the Cloud preview. The final automated checks use the fixture for PKCE, recovery and session refresh.

## Milestone 2B database setup

Apply the [personal workspace migration](supabase/migrations/20261210000100_personal_workspace.sql) once to your Studyspace **development** project. From the Supabase dashboard, select **Studyspace → SQL Editor → New query**, paste the complete migration SQL, review it, then select **Run**. This is the application migration. The files under `supabase/tests` are for disposable databases.

In **Table Editor**, confirm that `profiles`, `study_preferences`, `subjects`, `exams`, `topics` and `topic_edges` appear under the public schema and have RLS enabled. Check ownership policies in **Authentication → Policies**. The SQL Editor uses an administrative role, so its ability to see rows does not verify what an app user can see.

For a read-only check, open a second query and run the following. Expect six rows with `rls_enabled` true and ownership policies listed for all six tables.

```sql
select c.relname as table_name, c.relrowsecurity as rls_enabled
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname in
  ('profiles', 'study_preferences', 'subjects', 'exams', 'topics', 'topic_edges')
order by c.relname;

select tablename, policyname, cmd, roles from pg_policies
where schemaname = 'public' and tablename in
  ('profiles', 'study_preferences', 'subjects', 'exams', 'topics', 'topic_edges')
order by tablename, cmd;
```


In the preview, sign in, save your profile, finish personal setup and add two subjects, multiple exams and a few topics. Reload and sign in from another browser with the same account to confirm persistence. In a separate browser profile, sign in with another development account, confirm the first account’s records are absent, and verify that opening a copied Subjects URL cannot reveal the first account’s data. Sign out and revisit `/account/subjects` to check the sign-in redirect. The owner completed the hosted persistence, two-account isolation, RLS and rollback-only write protection checks and accepted Milestone 2C. See the [security report](docs/SECURITY_VERIFICATION.md) for the manually confirmed results and separate automated test evidence.

Exam reminder dates are saved for future use. Archive hides a subject and its children from personal views and retains its data. A restore interface, notifications, personal study resources, progress statistics and adaptive planning are outside this milestone. See [local database and browser checks](supabase/tests/README.md).

## Topic analysis

Materials supports source-grounded topic review. Personal analysis requires the [3C migration and server enable setting](docs/TOPIC_ANALYSIS.md). The demo includes an authored sample review that runs locally.
