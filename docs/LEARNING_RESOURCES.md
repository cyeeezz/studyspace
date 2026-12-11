# Learning resources (Milestone 4A)

**Status:** accepted by the owner on 11 December 2026 after live generation and review of Biology notes and flashcards.

Students generate, save, edit and study source-grounded **notes** and **flashcards** for confirmed topics. Quizzes and diagnostics are described in [assessments](ASSESSMENTS.md).

## Student workflow

Open a topic from **Study** or from the map's topic inspector (**Notes** or **Flashcards**). A topic with saved resources opens them; generation never runs on page load. A topic with no linked material explains how to link some instead of generating. Generation is one explicit click per resource and only uses the topic's linked passages.

- **Notes** render as distraction-free Markdown with numbered source markers and a source list. **Edit notes** saves a new version. **Regenerate** prepares a draft; the current notes stay until **Replace current notes**, and earlier versions are kept. **Mark as reviewed** completes a notes session.
- **Flashcards** use the same review component as the demo (reveal, Previous/Next, Again/Hard/Good/Easy, keys 1–4 and arrows). Ratings save as they are made, so a session resumes after leaving. **Edit deck** edits, adds or deletes cards (deletion archives the card and keeps its ratings). Regeneration works as for notes.

## Data model

Migration `20261212000100_learning_resources.sql` adds, all owner- and subject-scoped with RLS (select own rows only) and writes only through owner-checking functions:

| Table | Purpose |
|---|---|
| `resources` | One notes resource and one deck per topic, with the current version number |
| `resource_versions` | Immutable versions (`generated` or `edited`); notes body as Markdown |
| `flashcards` | Cards on a deck version; edits mark `edited`, deletion sets `archived_at` |
| `resource_citations` | Numbered sources per version or card with a title/page snapshot. Deleting a chunk sets `chunk_id` to null, shown as "Source removed" |
| `resource_generation_runs` | Reservation, draft, token usage and precise failure code per generation |
| `resource_sessions` | One study session per resource version; `completed_at` is evidence of studying, not mastery |
| `card_reviews` | Append-only self-reported recall, one rating per card per session, separate from assessment evidence |

`topic_analysis_allowances` gains an optional `resource_daily_limit` (1–40). Functions: `reserve_resource_generation`, `finish_resource_generation`, `apply_resource_draft`, `discard_resource_draft`, `save_resource_notes` (rejects stale edits), `save_flashcard`, `archive_flashcard`, `start_resource_session`, `record_card_review`, `complete_resource_session` (flashcards only after every active card is rated) and `resource_generation_allowance`.

## Generation and grounding

The server (`src/lib/learning-resources/server.ts`) loads the topic and the chunks linked to it or its subtopics through `topic_material_sources`, scoped to the signed-in owner, subject and ready documents. It sends at most 12 passages and 14,000 characters (24,000-byte envelope) with short labels `s1…`; larger selections are refused, not truncated. Instructions forbid content the passages do not contain and adapt sections to the material (definitions, processes, formulas, comparisons, worked examples only when present). Supplementary explanations are not supported.

Responses must pass operation-specific Zod schemas: notes (overview, 1–8 sections and 1–6 takeaways, `reasoning_effort: "low"`, 3,600 completion tokens) and flashcards (4–16 cards, 2,400 tokens). Each notes section has the same required fields (explanation paragraphs, key points, definitions, steps, formulas with meanings, examples, code and a comparison table), with empty lists where a field does not apply, so every schema-valid response converts. Passage IDs belong in each section's sources field; any inline label the model still writes, such as "(s1, s2)", is converted to the same numbered markers, and an unknown inline label rejects the response. The first live attempts failed with an earlier format whose optional block fields let valid output omit a field the converter required; they used about 1,000 of 3,600 tokens, so the budget was not the cause. The server rejects unknown source labels, duplicate or blank-less cloze cards and answers that repeat questions. Truncated, unreadable or invalid output is recorded with a precise failure and never saved. The database again checks that every citation belongs to the reserved chunks.

## Usage safeguards

Generation uses the same `STUDYSPACE_TOPIC_ANALYSIS_ENABLED=1` switch and inference client as analysis, with no retries. Database limits: one active generation per account and three globally, a 15-second cooldown, 8 generations per account per rolling 24 hours (or the account's `resource_daily_limit`) and 60 globally. Identical requests reuse the saved resource or run, and a saved resource is opened rather than regenerated unless the student explicitly regenerates. Unsent requests (`not_sent`) do not count. The demo never calls the server.

## Applying the migration (hosted, needs approval)

In Supabase **SQL Editor → New query**, paste the whole of `supabase/migrations/20261212000100_learning_resources.sql` and run it once. Expect "Success. No rows returned". Optionally raise the development account's generation allowance:

```sql
update public.topic_analysis_allowances set resource_daily_limit = 20
where owner_id = (select id from auth.users where email = 'your-main-account@example.com');
```

## Tests

`npm test` covers schemas, draft conversion, safe rendering, progression and the mocked generation flow. `supabase/tests/learning_resources.sql` rehearses generation, regeneration review, versioned edits, sessions and ratings, removed sources, limits and two-account and anonymous denial on disposable PostgreSQL. Hosted verification passed; see [security verification](SECURITY_VERIFICATION.md#milestone-4a--learning-resources).

## Limitations

Formulas render as monospaced text, not typeset mathematics. A topic with more linked material than one request allows must be split into subtopics. Notes and decks are per topic; subject-wide sets, quizzes, spaced-repetition scheduling and mastery are later milestones. A failed request that reached the provider counts towards the daily allowance. Generated notes can repeat a point across explanation, key points and takeaways, and can keep transitional phrases from the material (for example a reference to a later section); these are recorded as future prompt improvements and were not addressed, to avoid spending credits.
