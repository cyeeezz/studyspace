# Development plan

## Milestone 0 · Scope and documentation

Deliver the seven requested planning files and a source-based Rebound review. Verify that the docs agree on scope, schema, environment variables and milestones. The selected workspace had no starter source or Git checkout at inspection, so a starter-specific audit was unavailable. The Rebound reference was read from a separate temporary clone. Milestone 1 was approved with revised design and identity requirements.

## Delivery milestones

| Milestone and prerequisites | Acceptance criteria | Verification and manual walkthrough |
| --- | --- | --- |
| 1 · Foundation. Approval, destination workspace/repository, Node LTS. | App Router shell with five responsive routes, design tokens, shared header and bottom nav, clearly marked seeded demo entry and explicit empty states. Lockfile and env ignore rules in place. | Lint, typecheck, Vitest setup and production build. Playwright checks navigation, active route, keyboard focus and mobile overflow. Run the dev command, open Home and select every tab at desktop and phone width. |
| 2 · Account and subjects. M1 and a Supabase development project. | Sign-up, sign-in/out, persisted onboarding preferences, private subject CRUD, colours and multiple exams. Start without dates or documents. Two test users have isolated data. | Run migrations against a disposable database, exercise SQL/RLS policies including cross-owner links, Playwright auth and persistence. Create a subject with two exams, refresh and verify both remain. Sign in as the second user and check the first subject is absent. |
| 3 · Materials and topic review. M2, AI provider configuration and approved provider smoke test. | Private PDF upload and pasted text, versioned chunks, recoverable processing, review and edit proposed topics and relationships, Materials, Topics and interactive Knowledge Map views. | Vitest parser fixtures and mocked provider tests including wrong citations, invalid JSON and failed leases. Test private Storage with two users. Upload a small digital PDF, approve one edited topic, open its page citation and try a scanned PDF for the expected error. |
| 4 · Study and learning evidence. M3. | Saved editable notes, flashcards, quizzes, optional diagnostic, ratings, feedback and completion for free and subject-wide study. Mastery and XP persisted independently. | Vitest scoring, review intervals and XP rules. Integration tests for private answer keys and concurrent replay. Playwright covers reveal/rating, assessment and persistence. Take a quiz twice as distinct attempts, then refresh and inspect recorded results. |
| 5 · Adaptive calendar and Home. M2–M4. | Deterministic plan preview and apply, daily/weekly limits, multiple subject deadlines, guided tasks, locked/manual moves, early study, adaptive update and reason display. Finish onboarding with a plan or an empty workspace. | Vitest deterministic fixtures and cap boundaries including zero budget, week transitions, conflicting deadlines, locked work, unknown mastery and prerequisite conflicts. Integration tests for concurrent scheduling and stale previews. Playwright runs onboarding through quiz and replanning. Set tight limits across two subjects, preview and apply, then study a future task and inspect updated priorities. |
| 6 · Profile and release hardening. M5. | Heatmap, streaks, XP, stats, mastery trend and account/preferences UI. Complete demo loop reproducibly. Verify responsive and accessible error states and document release readiness. | Run full automated suite, check timezone and streak boundaries, keyboard and mobile workflows, and production build. Reset the demo, follow the complete story, then verify stats after reload. Vercel staging and production require separate user approval. |

For each implementation milestone run lint, strict type checking, relevant Vitest and Playwright tests, and a production build. Specify actual commands, outcomes and blockers in the milestone report. Use local Supabase or a disposable development project for integration and RLS checks. Use mocks for routine AI provider coverage; live smoke checks need credentials and cost approval. Milestone 0 has no application package to lint, type-check, test or build.

## Assumptions and open decisions

| Item | Current proposal or decision needed |
| --- | --- |
| Workspace and GitHub | An independent app is scaffolded at the workspace root. The owner designated the private repository `cyeeezz/studyspace` for version control. |
| Demo | Use seeded sample content, browser-local progress and reset. Cross-device persistence belongs to accounts. Confirm whether reviewers require a shared or reset-on-open demo. |
| Availability | Proposed date-based schedules, local Monday-start weeks and hard per-day and per-week caps. Confirm whether hour-of-day windows are needed later. |
| Schedule defaults | Start with a 14-day horizon and recommend 25-minute sessions. Tune configurable scheduler and scoring settings with sample fixtures and student feedback. |
| Exams and reminders | Dates optional, subject-wide by default and in-app reminders only. Confirm when reminders should start appearing. |
| Usage limits | Document bounds are provisional. Decide per-user generation budgets and maximum plan/session history before public release. Verify PDF package compatibility and Vercel runtime limits in M3. |
| Model | Official documentation supports the candidate described in Architecture. Confirm project access, schema behavior and spend budget before enabling. |
| Data and accounts | Confirm launch region, retention, account deletion workflow and auth email configuration before public use. |
| Branding | Working description “Adaptive study workspace.” Studyspace is the temporary wordmark. The design system records the updated palette. |

## Beginner review for Milestone 0

Open Product Specification and confirm the onboarding and five pages match the intended demo. Open Development Plan and review the proposed sequence and open decisions. The original planning review required no manual setup. No accounts, credentials or setup commands are needed to review this milestone.

## Milestone 1 status

The frontend foundation is implemented as an independent workspace with a shared local demo model and all five primary routes plus a setup preview. Live integrations remain scheduled for later milestones. The current demo uses a fixed sample date. Real capacity checks, persistence across devices, multi-exam editing and adaptive planning are upcoming. Milestone 2 requires a separate approval.

Verified on Node.js 24.22.3 with ESLint, strict TypeScript, a Next.js production build, 2 Vitest tests and 7 Playwright tests against the production server. Chromium viewport checks covered 1440 × 900, 1024 × 768 and 390 × 844. Screenshots are in shared/screenshots. The token contrast check covered 11 text/background pairs in each appearance.

### Run and inspect the prototype

From the project root with Node.js 22.13 or later, run `npm ci` followed by `npm run dev`. Open `http://localhost:3000/demo` in your browser. No environment file is needed. Use the five links at the bottom to visit each page and use the graduation-cap icon in the header for setup. Use **Reset demo changes** in Profile to restore the original sample.

For local verification, run `npm run lint`, `npm run typecheck`, `npm test` and `npm run build`. Install the Playwright browser with `npx playwright install chromium` before running `npm run test:e2e`. If Chromium is already installed, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to its executable path instead.

## Milestone 1.1 · Guided study and knowledge map refinement

The frontend demo uses a coral identity, a layered glass-inspired dock and a focused Home agenda. Guided study stores activity state under stable task IDs. Free study uses subject/topic IDs in a separate namespace. The existing browser-storage key and previously finished tasks are retained. Legacy completions have no reconstructed activity history.

Each required activity completes independently. Notes use explicit review, flashcards record one rating per card per activity, and quizzes store locked checked answers and a separate record for each retry. A valid submitted attempt completes the quiz regardless of score. The session summary gates the finish action, and finalising the scheduled task updates Home, Calendar and the Profile completion count once. The fixed sample date, historical mastery, historical statistics and scheduling recommendations are still illustrative.

Topic graphs store stable IDs, positions and typed relationships per subject. Rename preserves learning resources and scheduled session identity. Removing a topic removes its map relationships and leaves existing scheduled sessions available. The map rejects missing endpoints, self-connections, duplicate relationships and prerequisite cycles. No graph generation or live services are involved.

For manual review, open the first pending Mathematics session from Home. Review the notes, rate three cards, answer and submit three questions, then finish from the summary. From Subjects, open Biology’s Knowledge Map, select a node, move it and try both relationship filters and the list view. Refresh to confirm the browser-local changes. Milestone 2 and GitHub backup await separate approval.

The design reference was Rebound source revision `c41881a5ccf627e180dcdeeeec48b3b58d086cc5`. Its live Streamlit endpoint looped through sign-in redirects during review. No reference-app code or artwork was imported. Review images, including the prior Home capture, are under `shared/milestone-1.1`.

Verification passed on the production build with ESLint, strict TypeScript, 4 Vitest tests and 11 Chromium Playwright tests. All five routes and the setup preview were reviewed at 1440 × 900, 1024 × 768 and 390 × 844. Eleven token contrast pairs in each appearance exceeded 4.5:1.

## Milestone 1.2 · Profile activity calendar

Study Activity now presents Monday-first weeks, month markers and a five-level coral intensity scale. The default is six months, with three-month and one-year views. Arrow keys move by day or week, and Home and End jump to the displayed range boundaries. The calendar scrolls horizontally on smaller screens while its weekday labels remain visible.

The heatmap combines labelled sample history with completed notes, flashcard sets and quizzes projected from saved guided and free-study progress. Each category counts once per session. Quiz retries, individual card flips or ratings, and finishing a scheduled session after its learning activities are complete add no extra heatmap credit. All demo completions use the fixed demo day, even when the task is scheduled on another date. Older sample counts have no per-day XP or activity breakdown. The heatmap accepts dated totals with optional breakdown and XP values for a future persistent source.

For manual review, open Profile, switch between the three ranges and select a day. Complete a learning activity, then return to Profile and refresh to see the saved count. Desktop and mobile review screenshots are under `shared/milestone-1.2`.

Verification passed with ESLint, strict TypeScript, a production build, 6 Vitest tests and 13 Chromium Playwright tests. The focused calendar checks cover month and year boundaries, all ranges, hover and keyboard navigation, mobile tap and scrolling, light and dark appearances, saved completion and duplicate protection.

## Milestone 1.3 · Knowledge map and assessments

The existing React Flow canvas now owns live drag, pan and zoom state. Only completed drags update saved topic positions. Selection and filter changes project stable IDs without remounting the canvas, and expanded mode retains the same viewport. The inspector uses a bounded desktop area so its content does not determine canvas size. Wheel zoom anchors to the cursor, and supported touch browsers can pinch to zoom. Prerequisite arrows and dashed related edges remain distinct.

The quiz model supports eight formats, including multipart questions with separately saved responses and explicit mark totals. Open Study → Free study → Quiz → Configure quiz to select the subject, topics, count, question formats, level and practice or exam mode. The finite seed bank reports shortages and offers the available count. Existing basic quizzes remain available. The Functions guided session provides a predefined mixed-format example. Exam submission locks answers, and answered written work stays pending until a learner records rubric points. Submitted quiz activity and assessment marks remain separate.

The demo stores drafts and assessments in the existing browser-local store, including compatibility for earlier multiple-choice attempts. Exam feedback is hidden in the interface before submission. Secure exam delivery, persistent assessment storage and AI-assisted marking are later milestones.

Production verification passed ESLint, strict TypeScript, 8 Vitest tests and 18 Playwright Chromium tests. Browser checks covered all eight formats, exam answer concealment and locked submissions, resume and retry, guided completion with pending marks, cursor-anchored wheel zoom, touch pinch emulation, live edge movement before drag persistence and viewport retention. Review captures are under `shared/milestone-1.3`.

## Milestone 1.4 · Verification and backup preparation

The owner accepted the frontend through Milestone 1.3. Milestone 1.4 verifies the accepted source and prepares the first backup to the private `cyeeezz/studyspace` repository. Repository access, remote history and approval must be checked before creating a commit or pushing. The backup covers the application, docs, tests, lockfile and configuration. Browser-local demo progress, generated output, credentials and Cloud workspace files stay outside the backup.

ESLint, strict TypeScript, 8 Vitest tests, 18 Playwright Chromium tests against the production server, and the Next.js production build passed. The verification covered the map, eight quiz formats, guided study and the Profile heatmap. The Cloud workspace root had no usable Git metadata. A read-only HTTPS repository check returned 403, and the connected GitHub repository search did not list the private target. The source ZIP is available as a fallback. Repository access was subsequently restored and the first backup was verified on GitHub at `fa3723c79712826d6372c901569372b860850fec`.

## Subject-independent learning verification

The demo now includes authored resources and guided activities for Physics and Computer Science alongside the existing Biology, Mathematics and Psychology material. Cold and existing browser sessions use the same fixtures. Existing saved workspace state is preserved when the new seed subjects and tasks are added. Subject and topic IDs drive resource lookup, assessment filtering and progress attribution. Future document processing and AI generation remain separate milestones.

Verification passed ESLint, strict TypeScript, the production build, 10 Vitest tests and the 23-test Playwright regression suite. A separate Computer Science knowledge-map and mixed-quiz test also passed.


## Milestone 1 complete · Accepted frontend

The owner accepted the multi-subject frontend. The browser-local demo includes five main pages, light and dark appearance, the interactive knowledge map, guided and free study, eight quiz formats with Practice and Exam modes, written self-assessment, task and calendar synchronisation, and the activity heatmap. Subjects without learning resources show an empty state.

Milestone 2 introduces authentication and private subject persistence in separately approved stages. Document processing, inference and adaptive scheduling remain later milestones.

Acceptance verification passed ESLint, strict TypeScript, 10 Vitest tests, 24 Playwright tests against the production server, and the Next.js production build. Browser checks also confirmed the coral accent in both appearances.

## Milestone 2A · Authentication and workspace boundary

Add cookie-based Supabase Auth with server actions, server identity verification, a Next.js Proxy session refresh, default-email PKCE code exchange, optional token-hash confirmation, and account recovery. Public demo routes keep their browser-local provider. Personal routes use a separate layout, validate the session on the server and start empty. No personal records are imported from demo storage.

The dashboard and environment setup steps are in the README. Milestone 2B will add profile, preference, subject, exam and topic persistence, RLS and persistent onboarding after separate approval. No database migration was applied.

Workspace verification passed ESLint, strict TypeScript, the Next.js production build, 12 Vitest tests and 28 Chromium Playwright tests. Browser coverage included the unconfigured demo and a local Auth API fixture for registration validation, email-link routing, password recovery, protected routes, sign-out and account switching. The owner subsequently configured the development project and verified live delivery and use of the default authentication emails.

The default signup and recovery templates are supported on the Free tier. PKCE email links must open in the browser profile that initiated the flow. Custom SMTP is deferred. Configuration uses the project URL, publishable key and trusted application origin from the development environment. See the README for setup.

## Milestone 2A.1 · Authentication interface refinement

The owner verified delivery and use of the default Supabase authentication emails. The welcome page now pairs concise product copy and account actions with a labelled sample workspace. Sign-in, registration, recovery and feedback share a compact form layout and follow system appearance. The email callback, session management and separation between demo and personal workspaces retain the Milestone 2A implementation. Milestone 2B awaits separate approval.

ESLint, strict TypeScript, 13 Vitest tests, 29 Chromium Playwright tests and the production build passed. Review captures cover 1440 × 900, 1024 × 768 and 390 × 844 in light and dark. Automated authentication checks used the local Auth API fixture without sending real emails.

Milestones 2A and 2A.1 are accepted. Account identity and session handling are implemented. At 2A acceptance the personal workspace was an empty shell. See Milestone 2B below for its persistence status.

## Milestone 2B · Personal workspace persistence

The workspace implements personal Home, Subjects, Calendar, Study and Profile routes with resumable onboarding. The database migration covers profiles, study preferences, subjects, multiple exams, manual topics and relationships with RLS and graph integrity constraints. The demo remains browser-local. The owner subsequently applied the migration and verified hosted persistence and isolation during Milestone 2C.

Personal learning content, document processing, activity evidence, notifications and planning remain unavailable. Milestone 2C awaits separate approval.

Local verification passed ESLint, strict TypeScript, 16 Vitest tests, 33 Playwright tests and the production build. Disposable PostgreSQL 17 and PostgREST verified persisted browser changes, two-account isolation and anonymous denial with mocked Auth. A two-connection PostgreSQL check confirmed that just one of two concurrent opposing prerequisites can commit. The Cloud preview was rebuilt. Hosted verification was completed later in Milestone 2C.

## Milestone 2B.1 · Personal setup refinement

The owner applied the 2B migration to the hosted development database and reviewed the personal workspace. This refinement groups setup into About you, Your study routine, Your first subject and You’re ready. Existing checkpoints 1, 2–3, 4–6 and 7–8 map to these stages. Checkpoint 8 remains complete. Successful forward saves advance to 2, 4, 7 and 8 without decreasing an existing checkpoint. No schema or policy changes are required.

Profile and setup share the routine editor. The seven day values, session duration and weekly limit still use the existing preference record. New routines start with 60 minutes on weekdays, a calculated five-hour week and a 25-minute session preference. An existing cap is preserved until explicitly changed or removed. Effective capacity is the smaller of the daily total and the cap. Personal planning remains a later milestone.

Local verification passed ESLint, strict TypeScript, 18 Vitest tests, 34 Playwright tests and the production build. Browser tests used mocked Auth and disposable PostgreSQL/PostgREST for persistence. Screens were reviewed at 1440 × 900, 1024 × 768 and 390 × 844 in light and dark. The Cloud preview was rebuilt. See Milestone 2C for the subsequent hosted workspace verification.

## Milestone 2B.2 · Shared workspace and sample diagnostic

Demo and personal routes reuse the setup frame, routine editor and Profile preference summaries. Each mode has its own save adapter. The calendar grid and knowledge-map renderer share presentation across the two modes. Demo preferences remain in browser storage and personal preferences keep the existing Supabase representation. An existing weekly limit that differs from the saved total stays in force until explicitly replaced. A limit equal to the saved total is treated as derived because the schema has no separate override flag.

The diagnostic preview reuses the assessment engine with seeded questions from multiple topics, saved browser drafts, deferred feedback and evidence-based topic summaries. Sample revision suggestions are separate from mastery and planning. The conceptual reference was Rebound's diagnostic navigation and results flow at revision `c41881a`. Personal diagnostics still require assessment resources in a later milestone.

Verification passed ESLint, strict TypeScript, 20 Vitest tests, 36 Playwright tests and the production build. Automated personal-workspace checks used mocked Auth with disposable PostgreSQL/PostgREST. The Cloud server passed setup and Profile dialog width checks at 390, 1024 and 1440 pixels. These automated checks used fixture data. See Milestone 2C for hosted verification.

## Milestone 2C · Accepted

The six-table migration and personal/demo boundaries were audited. Server-managed Auth cookies now use `HttpOnly`. Single-record writes report an unavailable record when no row was affected. The existing migration is unchanged.

The owner confirmed successful hosted persistence, two-account isolation, read isolation, RLS on all six private tables, cross-account write protection, positive ownership controls and rollback and cleanup of temporary records. This closes the hosted verification gate. See the [security report](SECURITY_VERIFICATION.md) for the owner-confirmed results and separate automated evidence.

## Milestone 3A · Server inference foundation complete

The owner approved the server-side inference foundation. The OpenAI-compatible client supports bounded text and JSON Schema requests with Zod validation and mocked transport tests. No student-facing workflow calls the client yet.

The owner approved exactly one live structured-output smoke attempt using a synthetic school-science glossary prompt and a 96-token completion cap. The configured model was `accounts/fireworks/models/glm-5p3-flash`. The connection was refused (`ECONNREFUSED`) before any HTTP response. The application returned `Inference failed (unavailable).` Automatic retries were disabled and no second attempt was made. No live JSON, Zod validation result, provider token usage or billable cost was available. Milestone 3A.1 diagnosed the transport failure and the subsequent live check passed.

## Milestone 3A.1 · Inference connectivity and runtime

Cloud Node.js v24.22.3 reproduced `ECONNREFUSED` for a public host and the Fireworks API when native proxy support was off. Enabling it before process startup restored public HTTPS (200) and reached the Fireworks model-list endpoint (401 without credentials). The Cloud proxy accepted both CONNECT tunnels and TLS verification passed.

The Next.js launch commands and explicit smoke command now share a native proxy-aware startup path. The smoke command exercises the same server-only client and reports validated output and token usage. See [inference runtime and smoke test](INFERENCE.md). Milestone 3B remains unopened.

Verification passed ESLint, strict TypeScript, 33 Vitest tests, 36 Playwright tests and the production build. Playwright used mocked Auth with disposable PostgreSQL and PostgREST. The standalone smoke command also passed with a mocked fetch that asserted one request, the 96-token cap and the inherited Node proxy setting. No authenticated inference was run during those automated checks.

The separately approved live run of `npm run ai:smoke` passed on 11 December 2026. It made one request with retries disabled using a synthetic evaporation glossary prompt and the configured `accounts/fireworks/models/glm-5p3-flash` model. The result passed the Zod schema. Fireworks reported 37 input tokens, 0 cached input tokens, 81 output tokens and 118 tokens total. This completes Milestone 3A. Milestone 3B awaits owner approval.

## Milestone 3B · Private learning materials

Digital-text PDF, UTF-8 TXT and pasted-text preparation are implemented. Subjects, Study and optional onboarding share the private Materials workflow. The new migration adds documents, chunks and the private Storage bucket with tenant policies. The owner reported applying the hosted migration and successfully testing authenticated upload and text extraction. Hosted tenant isolation, anonymous denial and deletion cleanup remain open before the GitHub backup. See [materials setup, limits and source processing](MATERIALS.md). No topic extraction or inference is part of this milestone.

The closeout rerun passed ESLint, strict TypeScript, 38 Vitest tests, 38 Playwright tests, the production build and the disposable PostgreSQL policy rehearsal. Playwright used synthetic Auth and a Storage HTTP fixture with PostgreSQL/PostgREST for metadata and chunk persistence. No hosted migration or paid inference ran.

## Milestone 3C · Source-grounded topic review

Topic analysis uses explicitly selected ready materials, bounded server-side inference and source-validated, persistent drafts. Students curate topics and relationships before an atomic confirmation updates the existing map. See the [3C implementation, hosted migration and controlled live test](TOPIC_ANALYSIS.md). Live inference and hosted migration application await approval. Milestone 4 remains unopened.

Final local verification passed ESLint, strict TypeScript, 41 Vitest tests, 40 Playwright tests, the production build and disposable PostgreSQL policy and atomicity checks. Browser tests used mocked Auth, Storage HTTP and inference with disposable PostgreSQL/PostgREST. The Cloud preview has live analysis disabled.

### Milestone 3C · Hosted prerequisites

The hosted read-only PostgREST probe returned `PGRST205` for both topic analysis tables. The separate generation pause remains intentional pending live-test approval. The UI distinguishes missing database setup, access denial, temporary history errors and an empty history. See [the read-only migration inventory](TOPIC_ANALYSIS.md#verify-tables-rls-and-functions-together).

The separately approved hosted 3C trial passed with one synthetic analysis. The source-validated draft produced three suggestions and two proposed relationships. Two edited or selected topics and one relationship were confirmed, and the map and history persisted after refresh. See the [hosted verification result](TOPIC_ANALYSIS.md#hosted-controlled-verification-result). No further inference is approved.

## Milestone 3C · Accepted

Windows localhost authentication, the Windows PDF extraction path and topic analysis were restored and verified on 11 December 2026. The development account allowance migration was applied with owner approval. Analysis failures are recorded precisely (`truncated`, `invalid_json`, `schema`, `sources`, `unavailable`, `rate_limit`, `not_sent`) and shown to students as specific messages with the next available time. The owner accepted the milestone manually.

## Milestone 3D · Educational topic organisation · Accepted

Diagnosis of the first Biology run found page ranges that cut sections, a minimum topic count that forced padding, and prerequisites inferred from document order. Extraction, the output budget and model reasoning were not the cause. A deterministic outline now drives whole-section page ranges, section labels on passages and section statuses. The instructions require one topic per genuine learning unit, author-stated objectives and prerequisites only where the material states them. Existing topics are sent with short labels, parents and summaries. Synthetic science and mathematics evaluation cases check coverage, granularity, structural labels, duplicates, grounding and prerequisites; academic accuracy remains a manual rubric in [analysis evaluation](ANALYSIS_EVALUATION.md). Both Biology parts scored 2 of 2 on every applicable criterion, and the owner accepted the milestone manually.

Final verification passed ESLint, strict TypeScript, 66 Vitest tests in 14 files, the production build and the four disposable PostgreSQL suites. The 40 Playwright tests were not rerun in this session. Remaining limitations: heading detection is heuristic, cross-part relationships to existing topics are added by hand, and the map does not yet draw the topic hierarchy. Milestone 4 remains unopened.

## Milestone 3 · Complete

The remaining hosted document security checks passed on 11 December 2026 with a synthetic file: RLS and private bucket inventory, signed-out Storage denial, Account B's ordinary-role and application denials with a positive control, and owner deletion with Storage, metadata and chunk cleanup. See [security verification](SECURITY_VERIFICATION.md#hosted-checks-on-11-december-2026). Milestone 4A awaits owner approval.

## Milestone 4A · Complete

Students can generate notes and flashcard decks for a confirmed topic from its linked passages only, read and edit notes as versions, regenerate into a reviewable draft that keeps the current version, edit, add and delete cards, and study decks with persisted Again/Hard/Good/Easy ratings and resumable sessions. The demo and personal workspace share the flashcard review and notes renderer. Notes and flashcard sessions and card ratings are stored as learning evidence; no mastery is derived from them. Generation reuses the inference client and analysis switch with separate token budgets, schemas, source validation, limits and duplicate reuse. See [learning resources](LEARNING_RESOURCES.md).

The owner applied the hosted migration and, on 11 December 2026, accepted live notes and flashcard generation for the Biology topics after reviewing the results. The first notes attempts failed in conversion because optional block fields let schema-valid output omit required content; notes now use one section shape with required fields and empty lists, and inline source labels are converted to the numbered markers. The personal Subject page now shares the demo's layout (Topics · Knowledge Map · Materials · Study) through common components, shows Not assessed in place of illustrative mastery, and opens the same saved notes and decks from topic cards, the map inspector and Study. Hosted route and SQL security checks passed; see [security verification](SECURITY_VERIFICATION.md#milestone-4a--learning-resources).

Final verification: ESLint, strict TypeScript, 90 Vitest tests in 17 files, the production build and five disposable PostgreSQL suites passed. The Playwright suite was updated but not rerun. Future improvements: reduce occasional repetition between explanations, key points and takeaways, and drop transitional phrases copied from the material. Milestone 4B awaits owner approval.

## Milestone 4B · Complete

Signed-in students generate source-grounded practice quizzes for a topic and diagnostics across up to eight topics, using the eight existing question formats. Practice checks each question; diagnostics reveal answers after submission and report topic-level evidence with links to notes and flashcards. Objective formats are marked deterministically in the database, written answers are stored as awaiting marking, and pending or unanswered marks never count as incorrect. Attempts resume and retake without inference. Generation reuses the shared allowance, reservation and duplicate reuse, with up to two bounded requests and no automatic retry. See [assessments](ASSESSMENTS.md).

The owner applied migration 6 and, on 11 December 2026, accepted Milestone 4B after one live Biology practice quiz and one three-topic diagnostic. Findings from those runs added a written-question limit, readable blank labels, distractor and prompt guidance and a per-topic balance check. The hosted assessment security probe passed; see [security verification](SECURITY_VERIFICATION.md#milestone-4b--assessments).

Final verification: ESLint, strict TypeScript, 109 Vitest tests in 19 files, the production build and six disposable PostgreSQL suites passed. Playwright was updated but not rerun. Future improvements: reduce the share of recall questions and offer partial credit for multiple select. Milestone 4C (written-answer marking) awaits owner approval.

## Milestone 4C · Complete

Written answers are marked after submission: non-answers and exact model answers by database rule, the rest against their stored rubric with AI-assisted, criterion-level marking in bounded batches. The server and database validate every criterion and compute totals; failed items stay pending for an explicit retry. Results show per-criterion marks, feedback, the model answer and sources, and update the provisional result, topic breakdown and diagnostic priorities. The demo shows labelled simulated marking. Generation instructions now define difficulty by cognitive demand, favour reasoning and application, and require partial-credit rubrics. See [assessments](ASSESSMENTS.md#written-answer-marking-milestone-4c).

The owner applied migration 7 and, on 11 December 2026, accepted AI-assisted marking after marking the saved Biology quiz and diagnostic (two runs of one request each, 299 and 365 completion tokens; non-answers marked by rule; feedback judged fair). The owner also accepted a Study page correction: the personal workspace had a separately built Study page without Guided and Free study, so the demo's study layout was moved into shared components (`study-layout.tsx`) used by both versions, with personal Guided sessions following the student's topics in order and progress taken only from saved activity. The hosted marking probe passed; see [security verification](SECURITY_VERIFICATION.md#milestone-4c--written-answer-marking).

Final verification: ESLint, strict TypeScript, 123 Vitest tests in 20 files, the production build, seven disposable PostgreSQL suites and 31 Playwright demo tests passed; the 10 personal-workspace Playwright tests need the local PostgREST fixture and were skipped. Deferred: multiple-select partial credit (decide before 5A), question editing, mastery and XP. Milestone 5A awaits owner approval.

## Milestone 5A · Complete

Topic mastery is computed deterministically and server-side from marked answers of submitted attempts (no AI, no new evidence tables), weighted by difficulty, marking method and attempt recency, with separate evidence levels (Limited, Moderate, Strong), review status and coverage. Notes, sessions and self-rated flashcards are shown as study activity but never change mastery; pending and unanswered marks are excluded. Subjects, topic cards, the knowledge map (state tints, legend and a mastery inspector), Study, Home and Profile show the result; the demo labels its seeded values as sample. New multiple-select questions use partial credit (policy partial-v1, migration 8) while earlier questions and saved marks are unchanged, and generation now limits recall questions. `plannerTopics` provides the 5B planner contract. See [mastery](MASTERY.md).

Local verification: ESLint, strict TypeScript, 138 Vitest tests in 21 files, the production build, eight disposable PostgreSQL suites and the Playwright demo suite passed; 6 of the 10 personal-workspace browser tests ran with the mocked sign-in and passed, and the 4 that need the local PostgREST database were not run here (Windows instructions in `supabase/tests/README.md`). Migration 8 was applied to the hosted project by the owner on 11 December 2026.

Review corrections (5A): map nodes show the estimate and evidence level or Not assessed with state colours and a swatch legend; the map has View/Edit modes for adding, retyping, reversing and removing relationships (saved together, demo in browser storage, personal through `savePersonalRelationships` under the existing RLS, constraints and cycle trigger; no migration); Study uses shared subject tabs before the Guided/Free switch; the personal Profile shows real activity counts, subject mastery with coverage and the shared calendar heatmap built from persisted activity. Personal Guided Study now opens a session automatically, as the demo does: the most recently active unfinished session, else the next unfinished topic in order, else a completed state (`chooseGuidedSession` in `src/lib/study/guided-session.ts`, read-only; the 5B planner replaces it). Diagnostics stay optional. The owner accepted Milestone 5A and it was committed as `dc16f3a`. Verification: 158 Vitest tests in 23 files, nine disposable PostgreSQL suites, 31 Playwright demo tests and 6 of 10 personal browser tests (the other 4 need PostgREST).

## Milestone 5B · Functionally accepted; hosted security verification outstanding

A deterministic adaptive planner (no AI) turns 5A mastery and evidence, exam dates, prerequisite links, materials and the study routine into a saved 7-day plan: topic priorities (35% mastery gap, 30% exam urgency, 15% evidence gap, 15% revision urgency, 5% prerequisite importance), activities chosen per topic, sessions spread within daily and weekly capacity with subject fairness, prerequisites first without blocking, and plain-language reasons and warnings. Home, Calendar and Guided Study (with an All subjects tab) share the saved plan and the demo’s presentation components; sessions can be moved, skipped or refreshed, and status comes only from the student’s own recorded study (Guided or Free). Migration 9 adds the plan tables and functions. See [planner](PLANNER.md).

Final 5B refinements: onboarding is a closed setup flow (subject edits in a dialog; analysis with a primary Analyse button, page choices under Customise, the review shown automatically and confirmed topics listed as chips; finishing actions that save setup before opening notes or a diagnostic), and Free study can combine 2 to 8 topics of one subject (`?topics=`): each topic's notes on one page, one mixed deck from the existing flashcards, and a quiz across exactly those topics with at least one question each. Evidence stays per topic, so mastery and the plan count it as before; nothing is generated without a button press, and no migration was needed (assessments already supported several topics).

Acceptance (12 December 2026): the owner manually reviewed the onboarding, diagnostic, adaptive planner and combined Free study on Windows localhost (including a new account created through the Supabase dashboard) and **accepted the student-facing functionality of Milestone 5B**. Migration 9 is applied on hosted Supabase. Verification run: 199 Vitest tests in 28 files, TypeScript and ESLint clean, production build, ten disposable PostgreSQL suites including `study_plan`, 32 Playwright demo tests and 6 of 10 personal browser tests (the other 4 need PostgREST). Both hosted read-only scripts passed locally (`hosted_schema_verification.sql` 20/20, `hosted_plan_probe.sql` 14/14), but **they have not yet been run on hosted Supabase**, so hosted security acceptance (anonymous function permissions and two-account plan isolation) remains outstanding; `supabase/corrections/revoke_anon_function_execute.sql` is for use only if the anonymous check fails. Known limitations: the cause of the first empty plan after migration 9 is unconfirmed (self-repair and `[planner]` logging were added; no recurrence seen); the planner is deterministic and does not learn from completion patterns; combined Free study is limited to one subject; demo progress lives in browser storage.

## Milestone 6A · Lightweight gamification

XP, levels, current and longest streaks and seven achievements are derived on the server from completed resource sessions, submitted attempts and completed planned sessions, which students cannot write directly. There is no new table or migration and XP stays separate from mastery and the planner. Awards are capped at one per activity type, topic or assessment and local day; the daily plan bonus needs every planned session for the day completed, none skipped, with each scheduled activity matched by a genuine completion of that topic on that day. Profile shows one Study progress card (level, XP progress, streaks, collapsible achievements) above the heatmap in both modes; the demo version is labelled sample progress. Completion routes return a server-computed reward shown as a one-line note, and Home's Daily progress card states the plan bonus. See [gamification](GAMIFICATION.md). Owner review (12 December 2026) requested two corrections, now made: the Study progress card ships its own CSS module so demo and personal render identically (and a zero streak no longer reads "Current streak0"), and the plan bonus no longer trusts plan rows alone. Final corrections: both Profiles render Estimated mastery through the shared `mastery-trend.tsx` chart (personal: weekly replays of the unchanged engine on marked answers, subject lines in subject colours, gaps for no evidence, Not assessed in the key, topics to revise with evidence confidence), and both headers share one actions block (personal: Personal workspace indicator, Explore demo, avatar with the student's initials linking to Profile).

Closeout corrections (12 December 2026): the demo Profile's Estimated mastery card now uses the same chart, subject key and Topics to revise summary as the personal one, fed by clearly labelled sample evidence (the demo's existing sample subject and topic mastery; unassessed sample subjects stay Not assessed). Opening a protected `/account/...` page while signed out still redirects to sign-in, which now carries the requested page as `next`; after a successful password sign-in the student returns there. Only same-site `/account` paths are accepted (validated in `safeReturnPath`); anything else falls back to `/account`. Verification: ESLint, strict TypeScript, Vitest 222 of 224 (the two PDF-worker tests need `scripts/material-pdf-worker.mjs`, which was outside the checked copy; they are unrelated to 6A), the production build, and a browser check of the signed-out redirects. **Milestone 6A is ready for closeout; Milestone 6B is not started.**

## Milestone 6B · Final refinement and demonstration readiness

The demo now runs the real engines. `syncDemo` in `src/lib/demo-engine.ts` re-derives mastery and the plan whenever demo state changes (provider load, every update and reset). It uses `topicMastery` and `subjectSummary` on a small labelled sample history plus the visitor's submitted quizzes and diagnostics, and `buildPlan` with the demo's topics, prerequisite links, exam dates and routine. Started, finished and moved sessions are fixed and pinned, as in personal plans. The sample date stays fixed, so the demo never goes stale. Written answers count as self-assessed judgements (the same weight as AI-assisted marks) under the existing labelled simulated marking, and no inference is used. The demo storage key moved to v2, so older saves restart cleanly. Five browser specs that assumed the old hand-written plan, and four personal-account expectations from before the 5B onboarding and 6A sign-in return, were updated to the current behaviour with the same coverage.

Verification: ESLint, strict TypeScript, Vitest 228 of 228, the production build, 32 of 32 demo Playwright tests, 10 of 10 personal-workspace Playwright tests against disposable local PostgreSQL 16 and PostgREST 12.2.12 with mocked Auth and inference, and all nine migrations plus ten database suites on a fresh local cluster. The hosted schema verification and plan probe remain outstanding. Closeout (12 December 2026, owner-approved as the final application checkpoint): demo written answers are self-assessed feedback only and no longer count towards mastery (only automatically marked parts do). A relative demo date was assessed and kept as a documented limitation, because it would make the pre-rendered and browser states disagree and would re-anchor the sample history. Documentation was completed: README, [demo guide](DEMO_GUIDE.md), [user guide](USER_GUIDE.md), [setup](SETUP.md), [deployment](DEPLOYMENT.md), [architecture](ARCHITECTURE.md) and [limitations](LIMITATIONS.md), with Mermaid diagrams (sources in `docs/diagrams`) and screenshots from the real demo. **Accepted by the owner on 12 December 2026**, together with the documentation, diagrams and guides. Both hosted checks (schema verification and plan isolation) passed the same day. Milestone 7A (production release) is next and needs approval for the merge and deployment.
