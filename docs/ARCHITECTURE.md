# Architecture

## Application boundaries

Use one Next.js App Router application on Vercel with strict TypeScript. Server Components read authenticated workspace data using Supabase SSR cookie sessions. Client Components handle interactions such as calendar navigation, React Flow graphs, charts, quizzes and card reveals. Use Server Actions for ordinary forms and Route Handlers for uploads, auth callbacks and bounded AI processing. Validate data with Zod, verify session and ownership for each mutation, and use PostgreSQL RPC transactions for operations that affect multiple records. Use the Node runtime for PDF parsing and Fireworks calls. Keep user content and generated output out of shared caches and logs. GitHub is the intended source remote.

Keep pure scheduling, scoring and review rules in domain modules that accept a date and versioned configuration. Build a demo adapter over seeded fixtures and browser-local storage. Run identical pure rules in demo and account mode. Demo actions do not call Fireworks or touch private account storage. The production examination client receives prompt data without answer keys until final submission. Derive identity from the session and keep scoring keys server-accessible through restricted database functions.

## Upload and generation

Milestone 3B registers private documents and uses a bounded Node route handler for one file per request. The 3 MiB limit fits the current serverless body cap. A SHA-256 digest deduplicates within an owned subject. PDF.js extracts page text in a limited worker, and a database transaction publishes chunks with stable source coordinates and a ready status under a processing lease. The demo uses seeded material previews. The owner confirmed hosted authenticated upload and extraction. Hosted two-account isolation, signed-out access and cleanup remain separate acceptance checks. See [materials setup and processing](MATERIALS.md).

Use separate functions and Zod schemas for document analysis, topic proposals, summaries and compiled notes, edge suggestions, diagnostics, flashcards, quizzes and answer explanations. Scope each input to selected chunks; verify cited IDs against the exact allowed input and derive page numbers server-side. Validate answer indexes, edge endpoints, graph cycles, length and count limits before saving. Use editable drafts and explicit acceptance for topic and relationship suggestions. Preserve approved records and user edits when generating again. Record model, prompt/schema versions and generation status. Save reusable output and keep page loads read-only. Treat AI content as text or sanitized Markdown.

Use persisted generation runs keyed by owner, input hash, operation and version. Claim work with a lease, checkpoint bounded chunks, and resume through a user-initiated processing route if a request times out. Apply concurrency and usage limits. Retry transient failures with a small bounded budget, and offer a visible retry for unresolved failures. An explicit regeneration starts a new run. Never expose provider credentials or raw provider errors.

### Fireworks model verification

The server-only client in `src/lib/inference/server.ts` reads `FIREWORKS_API_KEY` and `FIREWORKS_MODEL` at client creation. Keep both blank in the tracked example and configure them in the workspace's ignored `.env.local` or its private runtime secret settings. The client uses the OpenAI SDK and the Fireworks serverless Chat Completions API. Plain text uses the default response format. Structured generation sends `response_format.type: json_schema` with a schema derived from a Zod object, then parses and validates the returned JSON with Zod.

Fireworks lists GLM-5.3 Flash (`accounts/fireworks/models/glm-5p3-flash`) as serverless with a 1040k-token context. The API documents `max_tokens` as the completion limit and `max_completion_tokens` as its alias. The cited public model listing does not specify a separate maximum output length. Studyspace defaults to 1,024 completion tokens and caps requests at 4,096. It leaves the provider's reasoning settings at their defaults and uses JSON Schema mode for structured responses, which Fireworks documents as disabling reasoning output. The format is suitable for prototyping explanatory text and schema-shaped study drafts. Factual accuracy and educational quality need evaluation and review.

The client uses a 30-second SDK timeout, zero automatic retries and no shared fetch cache. It returns sanitised error codes for invalid configuration, bad requests, timeouts, rate limits, unavailable service, truncation and invalid output. There is no public caller or automatic inference in this stage. The approved synthetic smoke attempt ended before an HTTP response with transport error `ECONNREFUSED` and application error `Inference failed (unavailable).` No retries were made. A subsequent unauthenticated comparison confirmed that native proxy routing restores HTTPS from Cloud. A separately approved smoke test through the corrected launcher verified API authentication, configured model access and live Zod-validated structured output. Fireworks reported 37 input tokens, 81 output tokens and 118 total tokens. See [inference runtime and smoke test](INFERENCE.md). [Model listing](https://fireworks.ai/models/fireworks/glm-5p3-flash) · [Chat Completions](https://docs.fireworks.ai/api-reference/post-chatcompletions.md) · [Structured outputs](https://docs.fireworks.ai/structured-responses/structured-response-formatting.md)

## Deterministic planning

Build a rolling 14-day preview across all subjects. For each topic, sum these proposed weights multiplied by signals clamped to 0–1. These values are configurable heuristics.

| Signal | Weight | Starting definition |
| --- | ---: | --- |
| Mastery gap | .35 | 1 − mastery; use .60 for unknown and label the reason “Not assessed” |
| Exam urgency | .25 | max(0, 1 − days until nearest relevant upcoming exam / 30); zero without an exam |
| Difficulty | .10 | Difficulty on a 1–5 scale mapped to 0–1; default 3 |
| Prerequisite importance | .10 | Number of active dependent topics divided by 3 |
| Overdue revision | .10 | Days since earliest outstanding due revision divided by 7; zero if none overdue |
| Flashcards due | .10 | Due cards divided by 10 |

Use subject-wide exams by default, with optional explicit topic scope. Rank candidates deterministically by score, earliest relevant exam and stable topic ID. If a chosen topic has a weak or unassessed prerequisite, offer the prerequisite first when there is a viable slot; surface a dependency conflict otherwise. Schedule up to one new block per topic per run, using the chosen session length. Aim to place work before its exam when possible and list capacity, deadline or dependency conflicts in the preview. Derive readable reasons from the largest contributions and preserve the score and weights version used.

Use local calendar dates in the learner’s IANA timezone and Monday-start weeks. Each insertion must fit both the day’s configured minutes and the remaining weekly minutes across all subjects. Zero minutes closes a day. Reserve past completed and manually locked allocations in their applicable day and week. Mark overdue work explicitly; replanning can replace or move unlocked pending work, preserving history. If the user lowers a cap below completed or locked allocations, keep those allocations, block additional work in those buckets and report the conflict. Moving or studying a future task early checks the target budgets and releases the old slot in the same transaction; explicit confirmation is required. Unscheduled free study records learning effort without adding a calendar allocation.

Preview is read-only. Apply only against the input revision used to produce it; a stale preview prompts refresh. Serialize cap-changing writes per owner and recheck caps inside transactions. Following completion, refresh the unlocked future schedule using current evidence and show changes on Home. Keep the current day’s tasks stable except for user actions.

## Learning evidence

Score submitted objective answers against the saved question versions. First assessed mastery equals topic accuracy for that attempt. Subsequent attempts apply `0.70 × old + 0.30 × new accuracy` per represented topic. Store attempt accuracy and before/after mastery; expose these weights as versioned configuration. Update mastery, evidence, activity and planning input revision in one transaction. Repeat submissions with the same attempt ID are idempotent.

For a card with previous interval I days, start with I = 1. Again sets the due time to 10 minutes from review. Hard uses max(1, round(1.2 × I)) days; Good uses max(2, round(2 × I)); Easy uses max(4, round(3 × I)). Again resets I to 1. Update review state and record the rating atomically. Keep mastery unchanged.

Initial XP rules award 15 for a first completion of a graded attempt, 2 per distinct card rated per local day, and 10 per explicit completed study session. Only completion of an actual activity earns XP; the session award requires at least one recorded task-linked activity, including explicit completion of a reading objective. Unique event keys prevent retry awards. Record actual study time from explicit active-session intervals, validating bounded elapsed time server-side and counting it once. Compute streaks and heatmap from qualifying activity by stored local day. Current streak can carry over through yesterday until today ends. Graph mastery from recorded changes and disclose assessed coverage.

## Frontend foundation

Milestone 1 uses an isolated local demo adapter with a fixed sample date. App Router pages read a shared typed fixture model through a browser-local store. The frontend makes no auth, database, document processing or inference calls. Rebound is an internal reference only. The application uses independent code and assets.

### Assessment formats and marking

A question has a stable ID, a version, topic and subject references, difficulty, source associations, explanation and a discriminated type payload. The supported formats are multiple choice, multiple select, true/false, fill in the blank, short answer, long answer, structured multipart and numerical. A structured item owns ordered leaf questions with separate IDs and sums their marks. A quiz attempt pins its ordered question versions and mode. Store drafts by leaf ID so navigating and resuming preserve multipart responses. Future server responses in exam mode must omit keys, explanations and rubrics until final submission. The browser-local demo hides this material in the UI but ships its sample key with the app.

Mark objective answers with explicit keys. Multiple select requires an exact option set. Blank matching trims surrounding whitespace and uses case folding only where specified. Numerical responses use finite decimal/scientific values, allow-listed unit factors and an absolute tolerance in canonical units. Mathematical notation in the client is literal text. Written responses use explicit rubric point selection in the demo. Preserve objective, self-assessed, and pending marks separately. Pending written marks are excluded from a final overall score until assessed. Submission credits the learning activity independently of marks. Later assisted marking should write separately attributed, reviewable rubric evidence through a server-side adapter.

### Subject-independent demo resources

The learning UI consumes a resource resolved by subject and topic ID. The demo adapter supplies notes, literal code examples, flashcard IDs and typed quiz questions. Display names and user-created topics cannot select another subject’s resources. Guided sessions resolve the same resource using their scheduled task scope. Free study saves under a subject and topic key. Configured quizzes use the destination topic’s progress key and retain each question’s own topic ID. The sample diagnostic shares the assessment renderer and marking rules without generating mastery evidence. The same resource shape can be projected from authenticated database records later.

### Milestone 2A identity boundary

The demo and account App Router groups use separate layouts. The demo layout owns the browser-local provider. Personal routes read the verified Supabase Auth user on the server on each request. Account responses are private and uncached, and private data is not stored in the demo provider or another client store. Next.js Proxy propagates refreshed cookies for protected routes. Server actions handle credential submissions, and the email callback exchanges a single PKCE code using the SDK’s verifier cookie or accepts a single supported legacy token hash/type pair. The SDK’s stored recovery marker and successful session exchange determine the fixed destination. Query-supplied destinations and recovery hints do not influence routing.

### Milestone 2B personal data

Authenticated routes under `/account` use a separate route layout and share the demo shell's navigation treatment, theme, subject icons, status states and knowledge-map renderer. They read user-owned records through a verified user-scoped client. Server Actions validate form input, scope reads and writes to the verified identity, and revalidate the personal layout. Supabase performs ownership and graph integrity checks. Server fetching bypasses shared caches and request memoisation is limited to the current render. A database failure shows a private-workspace error state. Public demo routes still use their own browser-local provider and data. No personal records are copied into the demo store.

An onboarding step is saved independently of the forms on that step. Each form saves to the same record used on Profile or Subjects. Users can skip creating a subject, exam or topic. Graph moves update only the moved topic's coordinates on drag completion.

### Milestone 2C verification

Server-managed Supabase session cookies use `HttpOnly`. Private reads use verified identity and no shared cache. Single-record updates and deletes check that a row was affected. See [security verification](SECURITY_VERIFICATION.md) for the local and hosted verification boundary and future storage requirements.

Milestone 3C analysis uses a single bounded inference request over complete selected sources. An atomic reservation supplies persistent rate, concurrency and duplicate controls. Zod and source membership checks run before saving a draft. Confirmation reuses the existing relational graph constraints in one transaction. Oversized selections are rejected before inference. See [topic analysis](TOPIC_ANALYSIS.md).
