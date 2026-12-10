# Milestone 2C security and persistence verification

Milestone 2C is accepted. The project owner manually verified the hosted Supabase development project and explicitly accepted the results. Automated and disposable-database evidence is recorded separately.

| Hosted check | Owner-confirmed result |
| --- | --- |
| Personal workspace | Saved data persisted and remained isolated between two separate accounts. |
| Read isolation and policies | Hosted read-isolation checks passed and RLS was enabled on all six private tables. |
| Write protection | Hosted cross-account write protection and the positive ownership controls passed. |
| Cleanup | The rollback and cleanup of temporary security test records succeeded. |

The hosted results are the owner's report. Codex did not execute the hosted checks or capture raw SQL output.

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

Hosted infrastructure logging was outside the review. Personal learning content, uploads, storage policies, inference and planning remain future work. The deferred exam uniqueness decision remains as described above.
