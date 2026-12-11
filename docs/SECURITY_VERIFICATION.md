# Milestone 2C security and persistence verification

Milestone 2C is accepted. The project owner manually verified the hosted Supabase development project and explicitly accepted the results. Automated and disposable-database evidence is recorded separately.

| Hosted check | Owner-confirmed result |
| --- | --- |
| Personal workspace | Saved data persisted and remained isolated between two separate accounts. |
| Read isolation and policies | Hosted read-isolation checks passed and RLS was enabled on all six private tables. |
| Write protection | Hosted cross-account write protection and the positive ownership controls passed. |
| Cleanup | The rollback and cleanup of temporary security test records succeeded. |

The hosted results are the owner's report. The AI coding assistant did not execute the hosted checks or capture raw SQL output.

## Database audit

The [initial migration](../supabase/migrations/20261210000100_personal_workspace.sql) enables row-level security on the six private tables. Policies apply to `authenticated`. SELECT and permitted DELETE operations require `auth.uid() = owner_id`. INSERT checks the new owner. UPDATE checks both the existing and resulting owner. Table and column grants further restrict these operations.

| Table | Permitted operations for the owner | Important constraints |
| --- | --- | --- |
| `profiles` | Select, insert, update | One row per Auth user. Valid timezone, appearance and onboarding checkpoint. Owner changes and deletes blocked. |
| `study_preferences` | Select, insert, update | Seven daily minute values and bounded weekly/session inputs. Owner changes and deletes blocked. |
| `subjects` | Select, insert, update | Owner-scoped unique active names. Archive is an update. Direct delete blocked. |
| `exams` | Select, insert, update, delete | Composite subject foreign key binds owner and subject. Date and reminder checks. |
| `topics` | Select, insert, update, delete | Composite parent/subject keys, no hierarchy cycles, unique topic titles and bounded paired graph coordinates. Topic removal cleans up incident edges and clears references from child topics. |
| `topic_edges` | Select, insert, delete | Composite endpoint foreign keys, no self-links, canonical undirected pairs, duplicate rejection and no prerequisite cycles. Direct update blocked. |

Graph positions live on the owned topic row. The browser writes a position after a completed drag. The restricted graph trigger checks the authenticated owner, takes a subject-row write lock before checking reachability, and uses an empty search path with qualified table references. Its schema and execution are inaccessible to ordinary clients. Anonymous table access is denied.

The [direct SQL test](../supabase/tests/personal_workspace.sql) executed under two synthetic authenticated identities and the anonymous role. It checked both accounts' ability to create and update their own records, foreign reads and mutations, spoofed ownership, cross-user and cross-subject references, invalid preference values, duplicate relationships, graph coordinates, cycle rejection, subject archive and topic deletion. It rolled back. A separate two-connection test confirmed that only one of two concurrently submitted opposing prerequisite edges committed. The [hosted read-only check](../supabase/tests/hosted_readonly.sql) was rehearsed against synthetic accounts in the disposable database.

## Security and reliability findings

| Severity | Finding | Resolution |
| --- | --- | --- |
| Medium | Server-managed Supabase cookies inherited the SDK default that allowed JavaScript to read them. | Set `HttpOnly` on the server client and Proxy. New and refreshed cookies use it, while HTTPS still uses `Secure`. Registration, recovery and the existing server-side PKCE exchange are regression-tested. Existing cookies acquire the attribute when rewritten. |
| Low | An update or delete filtered to zero rows could return success in the UI, for example when a subject was archived in another session. | Require the affected row for personal updates and deletes that operate on one record. Report a generic unavailable-record message when there is no match. |
| Low | The onboarding exam duplicate check and first-subject check are application preflights. Two concurrent submissions from separate sessions can race. | Same-form submission guards and database uniqueness for subject and topic names remain in place. The exam uniqueness decision is deferred until product rules define whether identical exam names and dates should be legal. |

Personal reads require a verified Supabase user, use the user's client, bypass persistent fetch caching and only deduplicate reads within a server request. Private routes return `Cache-Control: private, no-store`. Logout clears its Supabase cookie session and redirects out of the personal route group. The demo reads and writes a separate browser-local store. A personal data error returns an unavailable state. Confirmation accepts validated input and routes to fixed destinations. Current source does not log credentials or Auth tokens. Infrastructure-level callback logging and hosted provider logs were outside this inspection.

`npm audit --json` reported zero advisories for the installed dependency tree at the time of the check. The backup candidate was scanned for the configured values and common credential patterns without printing values. `.env.example` contains empty placeholders. `.env.local`, generated files, screenshots, test output, workspace metadata and credentials are excluded from the proposed backup.

## Persistence and regression evidence

Local browser coverage exercises profile creation and editing, display name and time zone, per-day availability, derived weekly time, an existing lower cap, session duration, legacy checkpoints, refresh and resume, Review setup, multiple exams, subject colours, manual topics, graph relationships and node positions. It also covers authenticated navigation, signing out and in, a second browser context, private route denial, archived subjects and topic deletion. Private writes go through PostgREST to PostgreSQL in these tests. Auth email delivery is mocked.

The product spec and proposed database schema include future tables for documents, storage, generated learning resources, assessment evidence and plans. The running personal workspace has only the six tables above. Its calendar shows saved exam dates, and its study and diagnostic pages show honest empty states until personal resources exist. The shared quiz and diagnostic engine currently runs only on seeded demo resources.

The suite also covers the public demo without Supabase credentials, shared setup and compact Profile settings, demo-only persistence, the multi-subject learning resources, supported quiz formats, Practice and Exam modes, diagnostic preview and results, guided study, heatmap, Calendar, responsive layouts and appearance.

## Reproducing the hosted checks

Use two dedicated development accounts and follow the [read-only isolation script](../supabase/tests/hosted_readonly.sql) and the [rollback-only write protection script](../supabase/tests/hosted_write_rollback.sql). The scripts use ordinary-role contexts for policy probes. Write probes operate on records created within one transaction. Unexpected success aborts the transaction, and the normal path rolls it back. A cross-account update or delete affecting zero rows is expected under the row visibility policies. Keep real account identifiers and credentials out of the repository.

## Automated and disposable database verification

Final backup verification passed ESLint, strict TypeScript, all 20 Vitest tests, all 36 Playwright tests and the production build. The disposable PostgreSQL role suite passed in this run, and the rollback rehearsal passed previously. The previous rehearsal left zero generated subjects. Playwright used disposable PostgreSQL and PostgREST for database coverage. Auth email delivery is mocked in Playwright. See the [fixture instructions](../supabase/tests/README.md) for running this suite.

## Remaining limitations

Hosted infrastructure logging was outside the review. The accepted Milestone 2C hosted checks cover the original workspace schema. The 3B document and Storage migration requires separate hosted verification. The deferred exam uniqueness decision remains as described above.

## Milestone 3B · Document isolation

The owner reported applying the migration and manually confirming real upload and text extraction in their authenticated hosted workspace. The owner's policy screenshot shows the four named table policies and three named Storage policies. The screenshot does not independently establish the RLS enable flags, bucket privacy settings or runtime tenant isolation.

The disposable PostgreSQL rehearsal used two synthetic authenticated users and an anonymous role. It checked positive ownership, rejection of foreign subject and object references, denied cross-account reads and changes, lease and chunk integrity, and deletion with dependent chunk cleanup. Playwright exercised the private workspace workflow with mocked Auth and Storage HTTP and actual metadata/chunk persistence via disposable PostgreSQL/PostgREST.

The source review found no raw document logging in the Materials route, data layer or parser worker. The worker's output streams are discarded. The server-only data layer uses the signed-in user's Supabase client, and Materials responses opt out of shared caching. Hosted provider logs were outside this review.

The hosted 3B checks passed on 11 December 2026. See [hosted checks](#hosted-checks-on-11-december-2026).

## Milestone 3C · Topic analysis

The analysis migration was rehearsed with two disposable authenticated identities and an anonymous role. Owner-scoped reservation and citation access, concurrent and duplicate reservation behaviour, cooldown, blocked foreign subject/chunk selection, atomic cycle rejection, idempotent confirmation, and preservation of manually edited topic positions passed. This is disposable database evidence. Hosted 3C migration and live inference remain pending.

## Hosted checks on 11 December 2026

Run against the hosted project from Windows localhost. "Automated" means read-only requests sent from the signed-in or cookie-less browser by the AI coding assistant through the application routes; "Manual" means the owner's own observation.

| Check | Method | Result |
|---|---|---|
| Account A and B subjects and materials stay separate | Manual (owner, both accounts) | Pass |
| B requests A's materials list, passages, stored file and 3C analysis by ID | Automated (signed in as B) | Pass: HTTP 404, no content |
| B requests A's passages and file inside B's own subject | Automated (signed in as B) | Pass: HTTP 404 `That material is unavailable.` |
| B opens a saved analysis by ID | Automated (made-up run ID; A's real run ID was not used) | Pass: HTTP 404 |
| Signed-out requests for A's materials, passages, file and analyses | Automated (no cookies) | Pass: HTTP 401 |
| Analysis allowance table not readable or writable by users | Automated (disposable PostgreSQL) | Pass |
| Development allowance applied to the owner account only | Automated (owner session reads limit 10) | Pass |

These application-route probes exercise the hosted boundary, including RLS on the ordinary-role client; direct Storage API write denial remains covered by the disposable policy rehearsal.

The remaining [hosted checklist](MATERIALS.md#remaining-hosted-security-checks) items then passed with a synthetic 226-byte TXT file uploaded by Account A to a test subject. No real learning material was used, and project and account identifiers are omitted here.

| Check | Method | Result |
|---|---|---|
| RLS enabled on `documents`, `document_chunks`, `topic_analysis_runs`, `topic_material_sources`, `topic_analysis_allowances` | Manual, read-only SQL inventory | Pass: all `true` |
| `study-materials` bucket private, 3 MiB limit, PDF/TXT only | Manual, read-only SQL inventory | Pass: `public = false`, `3145728`, `application/pdf`, `text/plain` |
| Storage policies on `storage.objects` | Manual, read-only SQL inventory | Pass: only `materials_insert`, `materials_select`, `materials_delete`, each for `authenticated` |
| Signed-out bare Storage URLs for A's object | Manual, private browser window | Pass: public endpoint HTTP 404 `Bucket not found`; authenticated endpoint HTTP 400 missing authorisation; no bytes |
| B's ordinary role (`authenticated` with B's JWT claims) reads A's object, document and chunks, marks the document for deletion and calls `remove_material_record` | Manual SQL run by the owner, rolled back | Pass: 0, 0, 0 rows, 0 rows updated, `false` |
| Positive control with A's claims in the same probe | Manual SQL run by the owner, rolled back | Pass: object 1, document 1, chunks 1, update allowed, removal refused while the object exists |
| B deletes A's file through the application, under A's subject and under B's own subject | Automated (AI coding assistant, signed in as B) | Pass: HTTP 404 both; A then downloaded all 226 bytes unchanged |
| A deletes the file through the application | Manual delete, then read-only SQL and automated download | Pass: 0 document rows, 0 chunk rows, 0 Storage objects; old download link HTTP 404 |

Milestone 3 hosted security verification is complete. No security issue was found.

## Milestone 4A · Learning resources

Run on 11 December 2026 against the hosted project from Windows localhost, after the owner applied migration 5. No AI request was made and no learning resource was created, changed or regenerated.

| Check | Method | Result |
|---|---|---|
| Signed-out read, generate, save notes and record review | Automated, cookie-less browser requests | Pass: HTTP 401 |
| Owner requests a topic under another subject, a made-up topic, notes, card, draft or resource | Automated, signed in | Pass: HTTP 404, no content |
| Unknown action | Automated, signed in | Pass: HTTP 400 |
| RLS, select-only policies and no write grants on the seven learning-resource tables; no anonymous execution of the RPCs | Owner-run [probe](../supabase/tests/hosted_learning_resources_probe.sql) | Pass |
| Account B reads, directly writes and calls every write RPC against Account A's notes, deck, card and latest run | Owner-run probe, rolled back | Pass: 0 rows, writes denied, every RPC refused |
| Positive control with Account A's claims | Owner-run probe | Pass: own resources and cards visible |
| Saved notes, deck and pending draft persist across reloads | Automated, signed in | Pass |

The probe was rehearsed on disposable PostgreSQL, including injected leaks that it reported, and leaves every row unchanged. Project and account identifiers are omitted. No security issue was found.

## Milestone 4B · Assessments

Run on 11 December 2026 against the hosted project after the owner applied migration 6. No AI request was made and no assessment was created, changed or regenerated.

| Check | Method | Result |
|---|---|---|
| RLS and no write grants on the nine assessment tables; no anonymous execution of the assessment functions | Owner-run [probe](../supabase/tests/hosted_assessments_probe.sql) | Pass |
| Answer keys have no client grant or policy and are not readable directly, even by their owner; generation runs store no keys | Owner-run probe | Pass |
| Account B reads, inserts or edits marks, and calls start, save, check, submit, review, archive and reserve against Account A's assessments | Owner-run probe, rolled back | Pass: 0 rows, writes denied, every function refused |
| Positive control with Account A's claims | Owner-run probe | Pass: own assessments, questions and attempts visible |
| Diagnostic answers hidden until submission; practice keys only after checking; pending written marks not counted | Live owner test and disposable PostgreSQL | Pass |

The probe was rehearsed on disposable PostgreSQL, including injected leaks that it reported, and leaves every row unchanged. Project and account identifiers are omitted. No security issue was found.

## Milestone 4C · Written-answer marking

Run on 11 December 2026 against the hosted project after the owner applied migration 7. No AI request was made and no mark was changed.

| Check | Method | Result |
|---|---|---|
| No anonymous execution of the three marking functions; no client write grants on `assessment_answers` | Owner-run [probe](../supabase/tests/hosted_marking_probe.sql) | Pass |
| Every AI-marked answer's marks equal its criteria total; no marks above the maximum; marking runs store no answer text | Owner-run probe | Pass |
| The owner cannot write marks directly | Owner-run probe, rolled back | Pass: denied |
| Account B reads A's answers, runs rule marking, reserves or finishes marking, or writes marks on A's attempt | Owner-run probe, rolled back | Pass: 0 rows, every function refused, writes denied |

The probe was rehearsed on disposable PostgreSQL, including injected faults that it reported, and leaves every row unchanged. Marking functions still run with the student's own session, so a student calling them directly could only record marks on their own pending answers (see [assessments](ASSESSMENTS.md#written-answer-marking-milestone-4c)). No other security issue was found.

## Hosted schema and plan verification (12 December 2026)

The owner ran both read-only probes in the hosted Supabase SQL Editor and reported the expected successful results. These are the owner's reported results; no raw output was captured in the repository.

| Check | Method | Result |
| --- | --- | --- |
| `supabase/tests/hosted_schema_verification.sql`: migrations 1–9 present, with tables, columns, functions and signatures, RLS and policies, indexes, constraints, triggers, and table, column and function permissions | Owner, hosted SQL Editor | Pass |
| `supabase/tests/hosted_plan_probe.sql`: study-plan isolation between two accounts and anonymous denial, leaving data unchanged | Owner, hosted SQL Editor | Pass |

Because the schema verification passed, including its function-permission checks, the conditional `supabase/corrections/revoke_anon_function_execute.sql` was not needed. Hosted security acceptance of the study plan (migration 9) is complete.
