# Assessments (Milestone 4B)

**Status:** accepted by the owner on 11 December 2026 after applying the hosted migration and running one live Biology practice quiz and one three-topic diagnostic, which generated, saved, marked and resumed correctly. The hosted security probe passed.

Signed-in students generate, take, resume and retake source-grounded **practice quizzes** for one topic and **diagnostic assessments** across several topics of a subject. The demo keeps its labelled sample questions and browser-local progress.

## Student workflow

- **Practice quiz:** Study → topic → **Quiz** (also from topic cards, the map inspector and the Subject Study tab). Choose 4–10 questions (default 6) and a difficulty; **More options** restricts the formats. Each question is checked as you go, showing the correct answer, explanation and sources. **Finish quiz** shows results. Saved quizzes can be resumed, reviewed or retaken without another generation.
- **Diagnostic:** Study → **Take a diagnostic** (also from the Subject Study tab and after topic analysis). Choose up to 8 topics with linked material and 4–12 questions (default two per topic). Answers stay hidden until **Submit diagnostic**; results show topic-level evidence with links to that topic's notes and flashcards. **Skip for now** returns to Study.
- Answers save as you type (a few seconds after stopping) and when moving between questions, so leaving resumes the attempt. Unanswered questions are reported separately, never as incorrect.

## Question formats and marking

The eight existing formats are reused: multiple choice, multiple select, true or false, fill in the blank, numerical answer, short answer, long answer and structured (2–4 parts of other types). The model chooses formats that suit the material from those allowed.

Marking runs in the database (`studyspace_private.mark_part`, mirroring `objectiveMarks`), so a student cannot submit their own marks:

| Format | Marking |
| --- | --- |
| Multiple choice, true or false | Exact option |
| Multiple select | All-or-nothing set match |
| Fill in the blank | Every gap must match an accepted answer, ignoring case and surrounding spaces |
| Numerical | Within the stored tolerance after unit conversion; decimals, scientific notation and a Unicode minus accepted; a required unit must be chosen |
| Structured | Each part marked on its own, giving partial credit |
| Short and long answer | Stored in full with the model answer and rubric, status **awaiting marking** until marked by rule or rubric (see written-answer marking below); never counted as wrong while pending |

The provisional result is earned ÷ automatically marked marks. Pending written marks and unanswered marks are shown separately. Topic labels (Secure in this attempt, Review, Revise next) use marked evidence only; a topic without it shows **Not enough evidence**. Results are described as one attempt, not mastery, and no mastery or plan data is written.

## Generation and grounding

The server sends the selected topics' titles, summaries, objectives and linked passages (ready chunks only, owner and subject scoped; up to 12 passages for a quiz, 4 per topic for a diagnostic). Notes are not used as the source. Each question must name a selected topic and cite 1–3 passages linked to that topic. The server rejects, and saves nothing for:

- unknown or other-topic passages, a topic outside the plan, a topic with no question, or a topic more than one question short of its plan;
- inconsistent keys (wrong number of correct options, missing option, repeated option, "of the above", malformed true/false, numerical answer without value, tolerance over 10% or 0.5, unit list without a base unit, blank count mismatch, rubric total different from marks, written question without model answer);
- more written (short or long) questions than about a third of a batch plus one, unless only written formats were selected (the model is given the limit as `written_limit`);
- duplicate prompts within or across batches, prompts that refer to a diagram, figure or image, formats that were not selected, or fewer questions than planned (one fewer per batch is accepted).

Options are shuffled deterministically so the correct answer has no positional cue, and placeholder blank labels ("gap1") are shown as "Gap 1". The database checks topics, citations and diagnostic coverage again before storing. Answer keys, explanations, model answers and rubrics live in `assessment_answer_keys`, which clients cannot read; `review_assessment_attempt` returns a key only for a checked practice question or a submitted attempt.

## Cost and reliability

- Generation runs only from the **Generate** buttons; opening, resuming and retaking never call the AI service.
- Up to 6 questions per request, 3,600 completion tokens each, `reasoning_effort: "low"`. Quizzes of 4–6 questions and diagnostics of up to 6 questions use **one request**; 7–12 questions use **two** sequential requests, the second told to avoid the first's prompts. Input is about 2–6k tokens per request.
- A generation counts once against the shared daily allowance used by notes and flashcards (default 8 per 24 hours), with the 15-second cooldown, one active generation per account, the global limit and duplicate reuse: the same topics, settings and passages open the saved assessment instead of generating. **Generate a different … anyway** bypasses only the duplicate check.
- Any failed request ends the generation without saving; there is no automatic retry. Messages name the cause, and for two-part generations which part failed. Logs record `[assessment-generation] run kind outcome batches questions finish completion_tokens reasoning_tokens detail` and never content.

## Data model

Migration `20261213000100_assessments.sql` (additive): `assessments`, immutable `assessment_versions`, `assessment_topics`, `assessment_questions` (public content and topic title snapshot), `assessment_answer_keys` (no client grant), `assessment_citations` (chunk set to null when removed), `assessment_attempts` (mode, timestamps, summary), `assessment_answers` (one row per part: response, status, marks, `marked_by` and `feedback` reserved for written-answer marking) and `assessment_events` (started, resumed, checked, submitted). It reuses `resource_generation_runs` (new kinds `quiz` and `diagnostic`, up to 24 sources, `topic_ids`, `settings`, failures `incomplete` and `coverage`); assessment runs store only a summary, never keys. Attempts reference the version they used, so later versions never change history. Deleting a topic keeps questions with their topic title.

## Applying the migration (hosted, needs approval)

In Supabase **SQL Editor → New query**, paste the whole of `supabase/migrations/20261213000100_assessments.sql` and run it once. Expect "Success. No rows returned". It does not change existing notes, flashcards or allowances.

For written-answer marking, run `supabase/migrations/20261214000100_written_marking.sql` the same way, once, after the assessments migration. It adds marking columns and functions only; existing attempts and marks are unchanged.

## Tests

`tests/assessments.test.ts` covers validation, keys, shuffling, batching, settings, rendering and topic evidence; `tests/assessments-flow.test.ts` covers mocked generation (one and two requests, duplicate across batches, truncation, coverage, reuse, limits, missing material) and read paths that never call inference. `supabase/tests/assessments.sql` rehearses reservation, coverage and citation rejection, key protection, duplicate reuse, shared allowance, diagnostic and practice attempts, marking edge cases, retakes, archiving, removed sources and topics, and two-account and anonymous denial.

## Live findings (11 December 2026)

The first quiz had four written questions out of six, leaving 9 of 11 marks awaiting marking; the written-question limit was added and the diagnostic then had one written question out of six (7 of 9 marks marked automatically). The diagnostic showed placeholder blank labels, one awkwardly attributed prompt, a distractor of the wrong kind and an uneven 3/2/1 topic split; the label display, prompt and distractor instructions and the per-topic balance check were added. Recall still made up most questions; this remains an instruction rather than a rejection rule, to avoid spending credits on rejected output.

## Hosted verification

`supabase/tests/hosted_assessments_probe.sql` is run once by the owner in the SQL Editor with two email placeholders replaced. It lists RLS and grants on the nine assessment tables, confirms that answer keys have no client grant or policy and that runs store no keys, then checks Account B against Account A's assessments, attempts, answers and functions inside a rolled-back block.

## Written-answer marking (Milestone 4C)

**Status:** accepted by the owner on 11 December 2026 after marking the saved Biology quiz and diagnostic live; the hosted marking probe passed.

After submitting, results show **Mark written answers** for answers awaiting marking, with a notice that the answers, questions, criteria and linked passages go to an external AI service. Marking never runs on page load, on opening saved results or on retake.

1. **Rules first (no AI):** `mark_written_by_rule` gives 0 to non-answers ("I don't know", "?", "not sure"…) and full marks to an answer identical to the model answer, ignoring case, spacing and punctuation.
2. **Rubric marking:** remaining answers (up to 12 per run) are sent in requests of up to 4 answers, 3,000 completion tokens each, `reasoning_effort: "low"`, at most 3 requests. Each answer carries its prompt (with the structured scenario), model answer, criteria with marks, the student's text (up to 4,000 characters; longer answers are flagged for review) and only the passages its question cites.
3. **Criterion-level results:** the model returns one whole-number award per criterion with evidence, what was correct, what was missing, misconceptions, an explanation, improvement advice, supporting passages and a review flag. The server rejects results for unsent or duplicated answers and sets aside any result whose criteria do not match the rubric, exceed a criterion's marks or cite other passages. The database checks the criteria again and computes the total itself.
4. **Partial failures:** completed batches are saved; answers without a valid result stay pending with a reason (`marking_failure`) and the results offer **Retry marking**. Nothing is retried automatically. Each attempt allows at most 4 marking runs, and each run counts once against the shared generation allowance.
5. **Untrusted answers:** answers are quoted data in the request; instructions inside an answer earn nothing and set the review flag, which the server also sets when an answer looks like it is steering the marker.

Marked answers show the awarded marks, **AI-assisted marking** or **Marked automatically**, what was done well, what was missing or incorrect, misconceptions, how to improve, the model answer, sources and a collapsible **Marking criteria** list with per-criterion marks and evidence. Totals, topic labels and diagnostic revision priorities update from the stored summary; marked answers are never remarked. The demo shows the same panel as **Simulated marking · demo only, no AI used**, built from the student's own self-assessment.

`tests/fixtures/marking-cases.ts` holds synthetic evaluation cases (correct, alternative wording, partial, incorrect, misconception, method with arithmetic slip, non-answer, irrelevant, manipulation) with expected criterion awards. Mocked tests check how each is handled; live marking quality must be judged on real runs.

**Trust boundary.** Marks are written only by owner-checked database functions, never by direct table writes, and marked answers cannot change. The marking functions run with the student's own session, so a student calling them directly could record marks for their own pending answers; no other account is affected. Preventing that entirely would need a server-only credential and is left for release hardening.

## Limitations

Questions cannot yet be edited, and regeneration creates a new assessment rather than a new version. Multiple-select questions generated from Milestone 5A use partial credit (policy `partial-v1`, see [mastery](MASTERY.md#multiple-select-partial-credit-policy-partial-v1)); earlier questions stay all-or-nothing. Symbolic mathematical equivalence is not implemented: equivalent numerical answers are judged by the marker within the rubric, and numerical questions use tolerance and unit conversion. No mastery, XP or scheduling is derived yet; `assessment_answers` with `status = 'marked'` is the objective evidence for that work.
