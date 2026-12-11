# Studyspace development handover

## Purpose and specification

Studyspace is a subject-independent revision workspace for organising exams and learning materials, mapping concepts, practising, and eventually planning study based on evidence. The [complete product spec](PRODUCT_SPEC.md), [design system](DESIGN_SYSTEM.md) and [milestone acceptance criteria](DEVELOPMENT_PLAN.md) are authoritative.

- The five main pages are Home, Study, Subjects, Calendar and Profile. The seeded demo includes guided and independent study, activity progression, mixed-format assessments, the diagnostic preview and a calendar heatmap. Demo changes stay in browser storage.
- The personal workspace uses Supabase Auth and PostgreSQL. It includes resumable four-stage onboarding, Review setup, study preferences and weekly availability, subjects, exams, topics and an interactive React Flow map. Demo and personal data remain separate while sharing presentation.
- Materials accepts private digital PDFs, UTF-8 TXT files and pasted text. Users can preview source text, rename, download, retry and delete materials. Topic analysis prepares editable, cited suggestions and relationships, which require explicit confirmation before affecting the map.
- The eight demo quiz formats are multiple choice, multiple select, true/false, fill in the blank, short answer, long answer, structured multipart and numerical. Practice and Exam modes and written-answer self-assessment already exist in the demo. Personal resource generation, private answer keys and learning evidence are future work.

Use the independent coral/orange visual identity inspired by Rebound, navy text, warm surfaces, light and dark themes and UK English. Keep workflows polished and low-density, especially onboarding and settings. Use progressive disclosure and preserve pan, zoom, drag, fullscreen and keyboard-friendly map inspection. Keep provider branding and earlier hackathon requirements out of the student experience. Never fabricate mastery for unassessed topics or weaken database security to work around a development issue.

## Architecture and source map

Next.js App Router, strict TypeScript, React, Tailwind CSS, Lucide, React Flow and Recharts provide the application. Supabase SSR manages sessions with an ordinary user-scoped client. PostgreSQL owns relational constraints, tenant isolation and atomic writes. The OpenAI SDK calls Fireworks from server-only code. Zod validates input and model output. PDF.js extracts text in a Node worker. Vitest covers units, and Playwright plus disposable PostgreSQL/PostgREST covers workflows.

| Location | Responsibility |
| --- | --- |
| `src/app/(demo)`, `src/components/provider.tsx`, `src/lib/demo.ts` | Browser-local demo and seed data |
| `src/app/(personal)/account`, `src/app/personal/actions.ts`, `src/lib/personal-data.ts` | Protected personal routes, onboarding, settings and server mutations |
| `src/proxy.ts`, `src/lib/account-auth.ts`, `src/lib/supabase` | Session refresh, auth redirects and Supabase clients |
| `src/components/knowledge-map.tsx`, `src/lib/graph.ts` | Shared map and relationship validation |
| `src/components/study-quiz.tsx`, `src/lib/diagnostic.ts` | Existing quiz and diagnostic preview |
| `src/lib/materials`, `scripts/material-pdf-worker.mjs`, `src/components/personal/materials.tsx` | Validation, private Storage, extraction, leases, chunks and UI |
| `src/lib/analysis`, `src/components/topic-review.tsx`, `src/components/personal/topic-analysis.tsx` | Source selection, reservations, validation, review and confirmation |
| `src/lib/inference/server.ts`, `scripts/server-runtime.mjs`, `scripts/ai-smoke.mjs` | Shared provider transport and opt-in smoke command |
| `supabase/migrations`, `supabase/tests`, `tests` | Additive schema, policy rehearsals and regression tests |

## Checkpoint status

Milestones 1, 2 and 3A were verified previously. Milestone 3B real uploads and extraction were owner-confirmed on hosted Supabase. The owner applied the 3C migration and passed its verification. The 3C application live test **succeeded** with exactly one approved request of the synthetic water-cycle passage. Zod and source membership checks passed. Three topics and two proposed links persisted, and the saved review reopened without another inference. The trial edited a title and summary, excluded one suggestion, confirmed two topics and one edge, and verified the source link, Not assessed status and persistence after refresh. The Biology PDF was outside the test. Actual token counts were not obtained from the review UI. Use the read-only query in the [live verification record](TOPIC_ANALYSIS.md#hosted-controlled-verification-result) if needed.

The temporary hosted subject **3C Water Cycle Trial** and its synthetic document, saved run, two confirmed topics and one edge remain for review.

On 11 December 2026 the owner manually accepted **Milestones 3C and 3D** after reviewing live Biology analyses, the academic topic organisation and the knowledge map on Windows localhost. Two section-based page ranges of the Biology sample produced seven source-grounded topics with author-stated objectives, prerequisites stated by the notes and related links where the notes call a link non-essential. The owner confirmed them and added two cross-part prerequisites by hand. See [analysis evaluation](ANALYSIS_EVALUATION.md). The remaining 3B hosted checks then passed with a synthetic file, so **Milestone 3 is complete**. See [security verification](SECURITY_VERIFICATION.md#hosted-checks-on-11-december-2026).

## Database, extraction and security

These migrations are already applied to the existing hosted development project, based on prior hosted verification and the owner's confirmations. Apply them in order only to a fresh disposable or separately approved development project.

1. [20261210000100_personal_workspace.sql](../supabase/migrations/20261210000100_personal_workspace.sql) creates the six original private workspace tables.
2. [20261211000100_private_materials.sql](../supabase/migrations/20261211000100_private_materials.sql) creates documents, chunks, processing functions and private `study-materials` Storage.
3. [20261211000200_topic_analysis.sql](../supabase/migrations/20261211000200_topic_analysis.sql) creates analysis runs, confirmed source links, reservation and confirmation functions and RLS.
4. [20261211000300_topic_analysis_allowance.sql](../supabase/migrations/20261211000300_topic_analysis_allowance.sql) adds a per-account allowance table with no user access, precise failure codes and limit details. The owner applied it on 11 December 2026 and granted the development account 10 analyses per rolling 24 hours in the SQL editor.
5. [20261212000100_learning_resources.sql](../supabase/migrations/20261212000100_learning_resources.sql) adds Milestone 4A notes, flashcards, versions, citations, generation runs, study sessions and card reviews. Applied to the hosted project by the owner.
6. [20261213000100_assessments.sql](../supabase/migrations/20261213000100_assessments.sql) adds Milestone 4B quizzes, diagnostics, protected answer keys, attempts and answers. Applied to the hosted project by the owner.
7. [20261214000100_written_marking.sql](../supabase/migrations/20261214000100_written_marking.sql) adds Milestone 4C criterion-level written marking, rule marking and marking runs. Applied to the hosted project by the owner.
8. [20261215000100_partial_credit.sql](../supabase/migrations/20261215000100_partial_credit.sql) adds Milestone 5A partial credit for new multiple-select questions by replacing the marking function only. Applied to the hosted project on 11 December 2026.
9. [20261216000100_study_plan.sql](../supabase/migrations/20261216000100_study_plan.sql) adds the Milestone 5B study plan (two owner-read-only tables and security-definer functions). **Not yet applied to the hosted project.** Until it is, Guided Study uses the interim topic-order default and Home and Calendar show no plan.

Enforce owner and subject scope throughout Storage, ordinary-role queries and RPCs. Never add a service-role credential to the application. Signed-out and cross-user access must be denied. Keep the bucket private and use generated registered paths with no upsert. Validate file bytes, lengths and hashes, preserve provenance and purge dependent chunk links when a source is deleted. Document deletion removes the object before purging metadata. See [Materials](MATERIALS.md) and [security verification](SECURITY_VERIFICATION.md).

Files are capped at 3 MiB each, five sequential files per selection and 30 documents per subject. PDF processing allows 40 pages and a 15-second worker deadline. TXT and paste use UTF-8. Extraction is limited to 120,000 UTF-16 units. Deterministic overlapping chunks retain page and source offsets. The processing lease supports retry after interruption. Scanned files need a digital copy or pasted text, and complex visual or mathematical layout can lose fidelity.

One explicit topic analysis accepts up to three documents, 18 chunks, 14,000 source characters and a 24,000-byte serialised input envelope. It can make one request with at most 2,800 completion tokens, `reasoning_effort: "low"` (GLM-5.3 models are thinking-only and reject `"none"`), a 30-second timeout and no retries. Persistent database limits enforce a one-minute cooldown, three reservations per account (up to 10 for an account granted an allowance in the SQL editor) and 20 globally per rolling day, and one active run per account and two globally. Reservations that provably never reached the provider are recorded as `not_sent` and do not count. There are no separate usage-budget environment variables. Long PDFs are offered as whole-section page ranges; oversized selections are rejected intact. The server log records the finish reason and token counts, never content. Multi-pass consolidation, background processing and independent factual validation are deferred. See [topic analysis](TOPIC_ANALYSIS.md) and [inference transport](INFERENCE.md).

## Run on Windows

Use **Node.js 24 LTS** and Git. The project declares a Node.js minimum of 22.13, but Node 24 matches the verified Cloud runtime and supports the native proxy opt-in when needed. In PowerShell:

```powershell
git clone --branch handover/milestone-3c https://github.com/cyeeezz/studyspace.git
cd studyspace
npm ci
Copy-Item .env.example .env.local
npm run dev
```

Keep a single checkout and open only that folder in VS Code. If PowerShell blocks `npm` scripts, use `npm.cmd` (for example `npm.cmd run dev`) rather than changing the execution policy. Open `http://localhost:3000` for the welcome page or `http://localhost:3000/demo` for the public demo. The demo can run with the placeholders blank. Edit the ignored `.env.local` on your own machine for personal access. Get the two browser-safe Supabase values from the existing project's **Connect** panel. Enter the private inference key only on your development machine and leave paid analysis off until authorised.

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY
STUDYSPACE_AUTH_ORIGIN=http://localhost:3000
FIREWORKS_API_KEY=YOUR_PRIVATE_FIREWORKS_API_KEY
FIREWORKS_MODEL=accounts/fireworks/models/glm-5p3-flash
STUDYSPACE_TOPIC_ANALYSIS_ENABLED=0
```

Keep the literal `localhost` host consistent. In Supabase **Authentication → URL Configuration**, add exact redirect allowlist entry `http://localhost:3000/auth/confirm` if absent, keeping existing entries. Verify the Site URL for the intended environment before any change. Signup and password recovery use the same callback and recovery continues at `http://localhost:3000/reset-password`. Use the same browser for the PKCE email flow. Retain default email templates and email confirmation. A simulator console or a localhost address is for the machine running the app.

`STUDYSPACE_ALLOW_CLOUD_LOOPBACK=1` is for the exact Cloud desktop address `http://127.0.0.1:3000` when the configured auth origin is the Cloud HTTPS portal. Leave it unset on Windows and public deployments. Do not copy Cloud proxy settings or credentials. The startup launcher enables `NODE_USE_ENV_PROXY` when the local process already has an authorised proxy configured. `HTTP_PROXY`, `HTTPS_PROXY`, `NO_PROXY` and any managed CA settings belong to the runtime, outside the project. Cloud live analysis was enabled only in the process used for the approved test.

The owner applied migration 5 and manually accepted **Milestone 4A** on 11 December 2026 after generating and reviewing live notes and flashcards for the Biology topics. Hosted learning-resource security checks passed. Existing notes, decks and a pending Cell Structure notes draft were kept. See [learning resources](LEARNING_RESOURCES.md).

The owner manually accepted **Milestone 4B** on 11 December 2026 after a live Biology practice quiz and a three-topic diagnostic, and the hosted assessment security probe passed. Existing notes, flashcards, the pending Cell Structure draft and both saved assessments were kept.

The owner manually accepted **Milestone 4C** on 11 December 2026: AI-assisted written-answer marking on the saved Biology quiz and diagnostic, and the shared Guided and Free study layout for the personal Study page. The hosted marking probe passed.

## Tests and remaining roadmap

Run `npm run lint`, `npm run typecheck`, `npm test` and `npm run build`. For browser tests use `npx playwright install chromium` then `npm run test:e2e`. For full authenticated fixtures use the isolated [database and browser instructions](../supabase/tests/README.md), with synthetic credentials, mocked Auth, Storage and inference, and disposable PostgreSQL/PostgREST. Do not use hosted credentials for that suite. The explicit `npm run ai:smoke` can spend credits and requires separate approval.

**Next development task.** Milestone 5A (deterministic mastery, partial credit and the review corrections) is complete, committed as `dc16f3a`, and migrations 1–8 are applied; see [mastery](MASTERY.md). Milestone 5B (adaptive planner, onboarding, diagnostic integration and combined Free study; see [planner](PLANNER.md)) was functionally accepted by the owner on 12 December 2026; migrations 1–9 are applied. The owner ran `supabase/tests/hosted_schema_verification.sql` and `supabase/tests/hosted_plan_probe.sql` in the hosted SQL Editor on 12 December 2026 and both passed, completing hosted security acceptance of 5B (see [security verification](SECURITY_VERIFICATION.md#hosted-schema-and-plan-verification-12-december-2026)). The planner replaced the interim `chooseGuidedSession` default, which remains only as a fallback when the plan is unavailable. Milestone 6A (XP, levels, streaks and achievements derived from existing records, with no migration; see [gamification](GAMIFICATION.md)) was accepted by the owner on 12 December 2026 after the closeout corrections (shared Study progress, Estimated mastery and header presentation, plan-bonus integrity and return-to-page after sign-in). It needs no migration. **Milestone 6B** (final refinement and demonstration readiness) is implemented and awaits owner acceptance: the demo's plan and mastery now come from the real planner and mastery engine (`src/lib/demo-engine.ts`, applied in the demo provider). **Milestone 6B was accepted by the owner on 12 December 2026** as the final application checkpoint before production. The written demo answers are now feedback only and are not mastery evidence, and the documentation set was completed: [README](../README.md), [demo guide](DEMO_GUIDE.md), [user guide](USER_GUIDE.md), [setup](SETUP.md), [deployment](DEPLOYMENT.md) (outstanding hosted checks and remaining manual actions), [architecture and algorithms](ARCHITECTURE.md) and [limitations](LIMITATIONS.md). Diagram sources are in `docs/diagrams` and screenshots in `docs/assets/screenshots`. **Next: Milestone 7A (production release)**, which needs owner approval for the merge, hosted checks and deployment. Keep demo and personal presentation in the shared components (`subject-view.tsx`, `study-layout.tsx`, `subject-tabs.tsx`, `quiz-question.tsx`, `mastery-view.tsx`, `knowledge-map.tsx`, `activity-heatmap.tsx`, `metric-grid.tsx`, `progress-summary.tsx`, `mastery-trend.tsx`, `demo-engine.ts`, and the header actions in `shell.tsx`) so the two versions stay consistent. Generation spends inference credits, so do not trigger it without approval; tests use mocked inference.

| Stage | Remaining roadmap |
| --- | --- |
| 3 · Complete | Materials, source-grounded topic analysis, academic organisation and hosted security checks accepted on 11 December 2026 |
| 4 · Study and learning evidence | 4A notes and flashcards, 4B quizzes and diagnostics and 4C written-answer marking complete. Remaining: server-held answer keys, optional personal diagnostic, persisted attempts, mastery and XP evidence |
| 5 · Complete (hosted security checks pending) | 5A mastery and 5B planner accepted. Delivered: deterministic plan preview/apply, daily and weekly limits, multiple deadlines, guided tasks, manual locks, adaptive replanning and explainable priorities |
| 6 · Profile and release hardening | Persisted personal progress and heatmaps, streaks, mastery trends, accessibility, resilience and release verification |
