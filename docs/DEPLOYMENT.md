# Deployment guide

Studyspace is a standard Next.js App Router application with Node.js server routes. The intended host is **Vercel**, connected to the GitHub repository, with the existing **Supabase** project and **Fireworks AI** for inference. Nothing in this guide has been deployed yet. Each deployment, any hosted SQL and any live inference needs separate owner approval.

## Build requirements

- Node.js 22.13 or later (24 LTS recommended). Build command `npm run build`; install command `npm ci`.
- Server routes run on the **Node.js runtime** (PDF.js worker threads and the inference client). Route durations are declared in code: 60 seconds for materials, analysis and resources, and 120 seconds for assessments (generation and marking). The hosting plan must allow these durations.
- The PDF worker and PDF.js assets are included in the server bundle through `outputFileTracingIncludes` in `next.config.ts`.
- Uploads are capped at 3 MiB per file, which fits typical serverless request-body limits.

## Environment variables

Set these in the host's environment settings for **Production** (and **Preview** if previews should support accounts). Do not commit them.

| Variable | Exposure | Production value |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Public (sent to the browser) | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Public | Supabase publishable key, never the service-role key |
| `STUDYSPACE_AUTH_ORIGIN` | Server | The exact production origin, `https://…`, no path |
| `FIREWORKS_API_KEY` | **Server only** | Private inference key |
| `FIREWORKS_MODEL` | Server only | For example `accounts/fireworks/models/glm-5p3-flash` |
| `STUDYSPACE_TOPIC_ANALYSIS_ENABLED` | Server only | `1` to enable AI analysis, generation and marking; blank to keep them off |
| `STUDYSPACE_ALLOW_CLOUD_LOOPBACK` | Server only | Leave **unset** |

No service-role key is needed or used. `NEXT_PUBLIC_` values are built into the browser bundle, so redeploy after changing them.

## Supabase

### Existing development project (already configured)

All nine migrations were applied manually in the SQL Editor. **Do not re-run them.**

1. ✅ Schema verified with the read-only `supabase/tests/hosted_schema_verification.sql` (passed on 12 December 2026; no anonymous execute correction needed). Re-run it after any future hosted schema change.
2. ✅ Plan isolation verified with `supabase/tests/hosted_plan_probe.sql` (passed on 12 December 2026).
3. **Migration history:** because the migrations were applied manually, the Supabase CLI's migration history may not list them. If you later use CLI-based deploys, mark them as applied first (for example `supabase migration repair --status applied 20261210000100`, repeated for each version), with approval. Do not repair or reset history as part of this release otherwise.

### A completely new database

Apply the nine migrations once, in order, to the empty project as described in [setup](SETUP.md#database-migrations). Then run the verification scripts above. The private `study-materials` bucket and its policies are created by the second migration.

### Authentication

1. **Authentication → URL Configuration.** Set **Site URL** to the production origin. Add `https://YOUR_PRODUCTION_ORIGIN/auth/confirm` to **Redirect URLs**, keeping `http://localhost:3000/auth/confirm` for development.
2. Keep **Confirm email** enabled and the default **Confirm signup** and **Reset password** templates. Links return a PKCE code to `/auth/confirm`.
3. **Email delivery:** Supabase's default sender is limited in recipients and volume. Before opening registration to judges or the public, configure **custom SMTP** (Authentication → Emails → SMTP settings). Until then, demonstrate personal accounts with team accounts that are already confirmed.

### Storage and data security

- The `study-materials` bucket must stay **private**. Uploads use owner-registered paths with no overwrite.
- Every private table has RLS scoped to `auth.uid()`. Clients can only read their own rows, and writes go through ownership-checking functions. Recorded checks: [security verification](SECURITY_VERIFICATION.md).

## AI inference

- The provider is Fireworks AI through the OpenAI-compatible Chat Completions API, called only from server code (`src/lib/inference/server.ts`). It uses a 30-second timeout, no automatic retries and Zod validation of every response.
- AI runs only on an explicit student action and within database allowances. The defaults are 8 generations per account per rolling day (60 globally) and 3 analyses per account per day (20 globally). Set a spending limit with the provider.
- The demo never calls inference.

## Deploy (when approved)

1. Merge the reviewed branch into `main` (approval required).
2. In Vercel, import the GitHub repository and choose the Next.js preset. Set the Node.js version to 22 or 24, and add the environment variables above.
3. Deploy a **Preview** first and run the smoke tests below. Then promote to **Production**.
4. Update the Supabase Site URL and Redirect URLs for the final production origin.
5. Replace the deployment-link placeholder in `README.md`.

## Post-deployment smoke tests

1. **Demo:** follow the [2–3 minute demo](DEMO_GUIDE.md#23-minute-demonstration) and confirm that the plan adapts after a quiz and that **Reset demo changes** works.
2. **Protected route:** in a private window, open `/account/profile` and expect the sign-in page.
3. **Sign-in:** sign in and confirm that you return to Profile.
4. **New account:** register, confirm the email in the same browser, complete setup and add a subject with an exam.
5. **Materials:** upload a small digital PDF and check that the extracted text shows page numbers.
6. **AI, if enabled:** run one topic analysis and confirm a topic. Generate notes and check the citations. Generate a short quiz, submit it and mark a written answer.
7. **Plan and Profile:** Home, Study and Calendar show the same plan, and Profile shows activity and XP.
8. **Sign out:** sign out and confirm that `/account` redirects to sign-in.
9. **Recovery:** request a password reset and complete it.

## Rollback

- **Application:** in Vercel, promote the previous successful deployment. The database schema is additive and unchanged by this release, so earlier builds remain compatible.
- **AI problems:** clear `STUDYSPACE_TOPIC_ANALYSIS_ENABLED` and redeploy. Everything else keeps working.
- **Auth configuration:** restore the previous Site URL and Redirect URLs.
- **Database:** no migrations are part of this release. Do not reset or drop hosted data.

## Hosted verification

Both hosted checks passed on 12 December 2026 (owner-reported; see [security verification](SECURITY_VERIFICATION.md#hosted-schema-and-plan-verification-12-december-2026)):

- ✅ `supabase/tests/hosted_schema_verification.sql`
- ✅ `supabase/tests/hosted_plan_probe.sql`

## Remaining manual actions before release

1. ✅ Hosted schema and plan checks: done and recorded.
2. Decide whether to record the migration history for CLI use, with approval.
3. Configure custom SMTP, or plan the demonstration around pre-confirmed accounts.
4. Create the Vercel project and add the environment variables. Set the provider spending limit.
5. Update the Supabase Auth URLs for the production origin.
6. Approve and perform the merge, the Preview deployment, the smoke tests and the Production promotion.
7. Replace the README deployment-link placeholder.
