# Supabase data model

The implemented schema is defined by the nine migrations in `supabase/migrations` (see [setup](SETUP.md#database-migrations) for the order). The diagrams below show the actual tables and relationships; the original design notes follow for reference.

## Entity relationships

Every table below carries `owner_id` (the Supabase Auth user) and is protected by row-level security. Child tables use composite foreign keys on (owner, subject, id), so a record can never point into another student's subject. The diagrams are grouped by domain for readability and use the actual table names from `supabase/migrations`.

### Workspace and materials

<!-- diagram: er-workspace -->
```mermaid
erDiagram
  AUTH_USERS ||--|| profiles : has
  AUTH_USERS ||--o| study_preferences : has
  AUTH_USERS ||--o{ subjects : owns
  subjects ||--o{ exams : has
  subjects ||--o{ topics : contains
  topics ||--o{ topics : "parent of"
  topics ||--o{ topic_edges : "source of"
  topics ||--o{ topic_edges : "target of"
  subjects ||--o{ documents : holds
  documents ||--o{ document_chunks : "split into"
  subjects ||--o{ topic_analysis_runs : "analysed by"
  topics ||--o{ topic_material_sources : "cited by"
  document_chunks ||--o{ topic_material_sources : supports
  topic_analysis_runs ||--o{ topic_material_sources : confirmed
  AUTH_USERS ||--o| topic_analysis_allowances : "may have"
```

### Learning resources and assessments

<!-- diagram: er-resources -->
```mermaid
erDiagram
  topics ||--o{ resources : "notes or deck"
  resources ||--o{ resource_versions : versions
  resource_versions ||--o{ flashcards : contains
  resource_versions ||--o{ resource_citations : cites
  document_chunks ||--o{ resource_citations : "cited passage"
  topics ||--o{ resource_generation_runs : "generation runs"
  resources ||--o{ resource_sessions : "studied in"
  resource_sessions ||--o{ card_reviews : records
  flashcards ||--o{ card_reviews : rated
```

<!-- diagram: er-assessments -->
```mermaid
erDiagram
  subjects ||--o{ assessments : has
  assessments ||--o{ assessment_versions : versions
  assessments ||--o{ assessment_topics : covers
  topics ||--o{ assessment_topics : "assessed by"
  assessment_versions ||--o{ assessment_questions : contains
  assessment_questions ||--|| assessment_answer_keys : "private key"
  assessment_questions ||--o{ assessment_citations : cites
  assessments ||--o{ assessment_attempts : attempted
  assessment_attempts ||--o{ assessment_answers : answers
  assessment_questions ||--o{ assessment_answers : answered
  assessment_attempts ||--o{ assessment_events : "event log"
```

`resource_generation_runs` also record assessment generation and written-marking runs (linked from `assessments` and `assessment_answers`). `assessment_answer_keys` has no client grant.

### Activity and planning

<!-- diagram: er-planning -->
```mermaid
erDiagram
  AUTH_USERS ||--o| study_plans : "has one"
  AUTH_USERS ||--o{ planned_sessions : "is scheduled"
  topics ||--o{ planned_sessions : "planned for"
  topics ||--o{ resource_sessions : "notes and flashcard sessions"
  topics ||--o{ assessment_answers : "marked evidence"
  assessments ||--o{ assessment_attempts : "submitted attempts"
```

Learning activity, mastery, XP and streaks are derived when read from `resource_sessions`, `card_reviews`, `assessment_attempts`, `assessment_answers` and `planned_sessions`. No separate activity, mastery or reward tables exist.

## Original design notes

This was the original proposed schema; some proposed relations (for example `exam_topics`, generic generation jobs and events) were not implemented or were implemented under the names shown above. All IDs are UUIDs unless stated otherwise. Use UTC timestamptz for event timestamps, date for calendar allocations and exams, and an IANA timezone for display and deriving event dates. Every private table carries owner_id bound to auth.users(id), including child tables. Use composite foreign keys with owner_id and subject_id where applicable to prevent cross-tenant and cross-subject references.

| Relation | Fields and invariants |
| --- | --- |
| profiles | owner_id PK, display_name, timezone, onboarding_step, planning_revision. |
| study_preferences | owner_id PK, seven weekday minute limits, weekly limit, preferred session length. Validate nonnegative caps and a positive bounded session length. |
| subjects | id, owner_id, name, colour, created_at, archived_at. |
| exams / exam_topics | Subject, title, date, optional reminder date. Optional join to covered topics; no rows means subject-wide. |
| documents | Owned subject, file or pasted source, validated PDF/TXT media, title, original name, generated private path, size and SHA-256 digest, lease and processing status, page/character counts and timestamps. |
| document_chunks | Owned subject/document composite key, stable ID, ordinal, page when applicable, normalised source offsets, text and processing version. Cascades on document deletion. |
| topics | Subject, optional parent topic, title, summary, objectives, difficulty, origin, current revision. Parent links stay in subject and must be acyclic. |
| topic_edges | Subject, from/to topic, directed prerequisite or related kind, origin. Unique by kind and endpoints, canonical order for undirected edges, reject self edges and prerequisite cycles. |
| generation_runs / topic_proposals | Operation, source hash, version, model, status, lease, attempt count and safe error code. Persist versioned proposals for topics and edges with pending/accepted/rejected states and resolving topic IDs. Unique active request identity. |
| resources / resource_versions | Subject, topic optional for subject-wide sets, kind (notes, cards, quiz, diagnostic), current version. Immutable version records include generation ID optional, origin, title, body and version. |
| flashcards / questions | Resource version and topic, card prompt/answer or question type, prompt, difficulty, position and maximum marks. Structured parents reference ordered leaf questions through parent_question_id. Public typed payload covers choices, blanks and unit labels. Keep keys, model answers, accepted alternatives, conversion factors, tolerances, explanations and rubric versions in restricted question_keys. Link source chunks using resource citations. |
| resource_citations | Resource version with optional specific card or question target, document and chunk ID, with foreign keys enforcing chunk-document match. Page derived from chunk. Allow tombstoning after source removal. |
| quiz_attempts / quiz_attempt_items / quiz_answers | Attempt records mode, optional session, cursor, start/submission timestamps and ordered immutable question versions in attempt_items. Each answer uses a typed response for a leaf question and is unique per attempt/leaf. Lock submitted responses, preserving separately attributed and versioned rubric assessments. Track objective, self-assessed and pending maxima separately. |
| topic_mastery / mastery_events | One current row per assessed topic. Immutable events include topic, attempt, evidence count, accuracy, old/new scores and algorithm version. Unique attempt/topic, scores between zero and one. |
| card_review_state / card_reviews | Current due time and interval per versioned card, append-only rating events with a unique request ID, before/after state and optional session. |
| plan_revisions / study_sessions | Applied revision includes input revision, config version and timestamp. Session includes topic, local date, duration, completion timestamp, lock flag, score and reasons snapshot, optional superseded marker. Pending and completed stored; overdue derived from local date. Moves preserve stable session IDs and record old/new dates. |
| activity_events / study_intervals | Kind, domain event ID, local event date, UTC timestamp, XP delta, optional study session. Uniqueness on award kind/domain key and card/local day where applicable. Intervals record explicit start/end, server-bounded credited minutes and an idempotency key. |

Keep revisions immutable so edits cannot change past scores. Edited content creates a new version; an edited card starts with fresh review state unless the student keeps the original card version. Index owner plus calendar date/status, owner plus actual event day, due timestamp, subject and document/ordinal. Add indexes for composite foreign keys. Join history to archived topics where appropriate. Exact enums, SQL constraints and JSON shapes are implementation work.

## Access and consistency

Enable RLS on all private tables and test with the anon key and distinct user sessions. Own-row policies compare owner_id with auth.uid() using USING and WITH CHECK; grant direct writes only for safe CRUD. Deny direct writes to mastery, scoring, activity, plans and other derived records. RPCs verify ownership from auth.uid(), restrict EXECUTE, use a fixed search path and explicit object names where elevated privileges are needed. Revoke client access to answer keys, generation leases and internal errors. A scoring RPC exposes feedback only for submitted owned attempts. Test malicious cross-subject resource and edge IDs, duplicate submissions and concurrent budget writes.

Milestone 3B defines private `study-materials` Storage with generated `owner-id/document-id/original` paths and PDF/TXT and size limits. Active owner checks occur at the application boundary and Storage policies require a registered path. The delete workflow removes the object before purging the document and cascading chunks. Account deletion cleanup and retained learning-resource citations are future design work. The owner reported applying the hosted 3B migration and confirmed the upload and extraction workflow. See [materials](MATERIALS.md) for the outstanding hosted policy and cleanup checks.

Milestone 1 does not provision a database or apply this schema. The local demo model uses sample identifiers and placeholder progress. It is separate from future production tables and is never migrated into an account automatically.

## Milestone 2B implementation

The [initial migration](../supabase/migrations/20261210000100_personal_workspace.sql) implements six private tables. Preference rows are independent one-per-owner records using Monday-first minute limits. Profiles store IANA time zone, appearance and onboarding step. Subjects support archiving. Exams hold optional date-only reminders. Manual topics can carry summary, objectives, optional parent and optional difficulty. The topic row stores its owner's graph coordinates because each topic currently appears in one personal subject map. The UI sends coordinates when a drag ends. No mastery records are created.

All tables reference the authenticated owner. Composite foreign keys enforce same-owner and same-subject references. Related edges are normalised by UUID order. Prerequisite edges keep their direction. A restricted trigger performs an owner-scoped subject row update before checking graph reachability, serialising conflicting inserts and parent changes. Graph edge edits use removal and insertion. RLS and column grants restrict authenticated mutations to the intended fields. Anonymous access has no table grants. Profile and preference rows can be seeded idempotently without overwriting existing values. Subject archive is an owner-scoped update.

[Isolation checks](../supabase/tests/personal_workspace.sql) run against a disposable database. Milestone 3B adds documents and chunks with a separate [policy rehearsal](../supabase/tests/private_materials.sql). Other relations remain design specifications for future milestones.

Milestone 3C adds owner-scoped `topic_analysis_runs` and `topic_material_sources`. Drafts and usage metadata stay on the run. Composite foreign keys scope confirmed citations to the original subject, run, topic and chunk. Reservation and confirmation use transactional database functions. See [topic analysis](TOPIC_ANALYSIS.md).

## Implemented in Milestone 4A

[`20261212000100_learning_resources.sql`](../supabase/migrations/20261212000100_learning_resources.sql) implements per-topic `resources` with immutable `resource_versions`, `flashcards` on a version, `resource_citations` with title/page snapshots that become "removed" when a chunk is deleted, `resource_generation_runs`, `resource_sessions` for completed notes and deck sessions, and append-only `card_reviews` for self-reported recall. Clients read their own rows; writes go through owner-checking functions. Quizzes, answer keys, card scheduling state, mastery and activity/XP tables remain future work. See [learning resources](LEARNING_RESOURCES.md).

## Implemented in Milestone 4B

Migration 6 implements the planned questions, keys and attempts as `assessments`, `assessment_versions`, `assessment_topics`, `assessment_questions`, `assessment_answer_keys` (no client access), `assessment_citations`, `assessment_attempts`, `assessment_answers` (one row per leaf part) and `assessment_events`, and extends `resource_generation_runs` for quiz and diagnostic runs. Clients select their own rows; all writes and marking go through owner-checking functions. Mastery tables are not created yet. See [assessments](ASSESSMENTS.md#data-model).

## Implemented in Milestone 4C

Migration 7 adds `criteria`, `review_required`, `marking_run_id`, `marked_at` and `marking_failure` to `assessment_answers` (with `marked_by` now `rule` or `ai`), lets `resource_generation_runs` record `marking` runs linked to an attempt, and adds `mark_written_by_rule`, `reserve_written_marking` and `finish_written_marking`. Attempt summaries add `ai_assessed` and `review`.

## Implemented in Milestone 5A

Migration 8 replaces `studyspace_private.mark_part` to support the `partial-v1` multiple-select policy stored in new answer keys. Topic mastery has no table: it is computed server-side from `assessment_answers`, `assessment_attempts` and `assessment_questions` (see [mastery](MASTERY.md)), so clients cannot write it and it always reflects the stored marks.

## Implemented in Milestone 5B

`study_plans` (one row per student: revision, inputs hash, change summary, horizon) and `planned_sessions` (subject, topic, date, estimated minutes, assigned and done activities, status planned/in_progress/completed/skipped/missed, pinned, reason, detail). Both are select-only for their owner; writes go through `sync_study_plan`, `save_study_plan`, `move_planned_session` and `skip_planned_session`, which act on `auth.uid()`, derive status from the student’s own study records, and keep one live session per topic per day. Topic deletion removes its planned sessions.
