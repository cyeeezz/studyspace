# Topic mastery (Milestone 5A)

**Status:** implemented with deterministic tests; awaiting owner review. No AI is used to estimate mastery.

## What students see

Subjects show `x% estimated mastery · n of m topics assessed` or **Not assessed**, with a progress bar once a subject has assessed topics. Topic cards, the knowledge map, Study session headings and guided session cards show a mastery badge: **Not assessed**, **Needs attention** (0–39%), **Developing** (40–59%), **Progressing** (60–79%) or **Strong** (80–100%), always with its evidence level. Each map node shows its title and either its estimate with its evidence level (for example `100% · limited evidence`) or **Not assessed**, on a soft background with a coloured left edge: grey (not assessed), muted coral (needs attention), amber (developing), soft blue (progressing) and soft green (strong). The legend uses the same swatches, and the same colours mark badges, subject bars and Profile rows; the state is always written as text as well. Selecting a topic shows the estimate, evidence level, review status, coverage, the latest assessment, questions that lost marks in the latest attempt ("Revise next"), separate study activity, a "How this is estimated" explanation and links to notes, flashcards and quizzes. Home and Profile list subject progress, the weakest assessed topics and how many topics still need a first assessment. The demo shows its seeded values labelled **sample**.

## Evidence

Mastery is computed on each request from stored records, never written by the client:

| Evidence | Used for mastery? |
| --- | --- |
| Marked parts (`assessment_answers.status = 'marked'`) of **submitted** quiz and diagnostic attempts | Yes: the only source |
| Written answers awaiting marking, failed marking | No; reported as pending until marked, then included once |
| Unanswered parts | No; reported separately, not treated as misunderstanding |
| Notes reviewed, guided or free study sessions, flashcard sessions | No; shown as study activity |
| Flashcard ratings (self-reported) | No; shown separately so they can never outweigh assessment results |

Each item keeps its stable identifiers: owner, subject, topic, attempt, assessment, question (and so its immutable assessment version), part, marks, maximum, marking method (`rule` or `ai`), difficulty, skill, question type and submission time. Items are de-duplicated by attempt, question and part, so nothing is counted twice; reopening results or refreshing writes nothing. Learning objectives are not linked to individual questions, so coverage by objective is reported as unavailable rather than guessed.

## Formula (`mastery-v1`, parameters in `src/lib/mastery/engine.ts`)

For each of the topic's latest five attempts: weighted score = Σ w × earned ÷ Σ w × available, where w = difficulty weight (Easy 1, Medium 1.25, Hard 1.5, unknown 1) × marking weight (rule 1, AI-assisted 0.85). Attempts are combined newest first with weights 1, 0.6, 0.36…, each also weighted by its available marks:

mastery = Σ 0.6^rank × Σ w × earned ÷ Σ 0.6^rank × Σ w × available, rounded to a whole percentage and clamped to 0–100.

Newer attempts count more, so improvement shows without discarding history; historical marks are never changed. Difficulty labels come from generation and are not proof of difficulty, so their weights are deliberately modest. Prerequisite and related topics do not influence each other.

## Evidence level and review

- **Strong evidence:** at least 6 distinct questions, from at least 2 different assessments, covering at least 3 skills.
- **Moderate evidence:** at least 3 distinct questions.
- **Limited evidence:** anything less (one correct recall answer is always limited).
- Lowered one level when the latest evidence is over 90 days old; capped at Moderate when the two latest attempts differ by more than 40 points. Retaking the same assessment adds attempts but not distinct questions or assessments, so it cannot raise the evidence level.
- **Review status:** Needs first assessment, Up to date, or Review due once the latest assessment is older than 3, 7, 14 or 30 days for Needs attention, Developing, Progressing or Strong. This is a scheduling indicator, not a model of forgetting; estimates are not lowered over time.
- **Parent topics:** subtopics are combined (simple mean) only when at least half are assessed; otherwise the inspector shows `x of n subtopics assessed`. **Subjects:** mean of assessed topics, always shown with the assessed count.

These are heuristics for evidence sufficiency, not calibrated probabilities or exam-readiness measures.

## Scenarios (from `tests/fixtures/mastery-scenarios.ts`, computed by the engine)

| Scenario | Input evidence | Estimate | State | Evidence | Explanation |
| --- | --- | --- | --- | --- | --- |
| New topic with no activity | none | – | Unassessed | – | No assessment evidence yet. |
| Notes reviewed and flashcards rated, no assessment | none, notes reviewed, flashcards rated | – | Unassessed | – | Notes or flashcards have been studied, but no assessment has measured understanding yet. |
| One correct recall question | 1 marked parts, 1 attempt(s) | 100% | Strong | Limited evidence | Based on 1 marked mark across 1 question from 1 assessment; latest attempt 1/1 on 11 Dec 2026. |
| Six varied correct questions across two assessments | 6 marked parts, 2 attempt(s) | 100% | Strong | Strong evidence | Based on 12 marks of marked answers across 6 questions from 2 assessments; latest attempt 6/6 on 12 Dec 2026; newer attempts count more than older ones. |
| Poor diagnostic performance | 3 marked parts, 1 attempt(s) | 20% | Needs attention | Moderate evidence | Based on 5 marks of marked answers across 3 questions from 1 assessment; latest attempt 1/5 on 11 Dec 2026. |
| Improved performance on a later assessment | 6 marked parts, 2 attempt(s) | 75% | Progressing | Moderate evidence | Based on 6 marks of marked answers across 6 questions from 2 assessments; latest attempt 3/3 on 15 Dec 2026; newer attempts count more than older ones. |
| Written answer pending marking | 1 marked parts, 1 attempt(s), 2 marks pending | 100% | Strong | Limited evidence | Based on 1 marked mark across 1 question from 1 assessment; latest attempt 1/1 on 11 Dec 2026; 2 written marks are still awaiting marking and not counted. |
| Same written answer after AI marking (1 of 2) | 2 marked parts, 1 attempt(s) | 69% | Progressing | Limited evidence | Based on 3 marks of marked answers across 2 questions from 1 assessment; latest attempt 2/3 on 11 Dec 2026. |
| Identical quiz taken once | 3 marked parts, 1 attempt(s) | 67% | Progressing | Moderate evidence | Based on 3 marks of marked answers across 3 questions from 1 assessment; latest attempt 2/3 on 10 Dec 2026. |
| Identical quiz retaken three times | 9 marked parts, 3 attempt(s) | 94% | Strong | Moderate evidence | Based on 9 marks of marked answers across 3 questions from 1 assessment; latest attempt 3/3 on 12 Dec 2026; newer attempts count more than older ones. |

## Multiple-select partial credit (policy `partial-v1`)

Multiple-select questions generated from this milestone carry `policy: "partial-v1"` and their option IDs in the answer key, and say so to the student. Marks = maximum × max(0, correct selected ÷ correct options − incorrect selected ÷ incorrect options), rounded to 2 decimal places (half up) and capped at the maximum. All correct options earn full marks, selecting every option earns 0, blank answers stay unanswered, and keys with no correct options earn 0. Questions generated earlier have no policy and stay all-or-nothing, and saved marks are never recalculated. Migration `20261215000100_partial_credit.sql` replaces only `studyspace_private.mark_part` (same signature and permissions); no table changes.

## Question generation

Each request now includes `recall_limit` (about a third of the batch) and a definition of each skill; a batch with more than one recall question over the limit is rejected, alongside the written-question limit. The stored `skill` is validated against the eight-skill list and used for coverage; it is not treated as proof of cognitive demand.

## Planner interface (for Milestone 5B)

`plannerTopics(client, owner)` in `src/lib/mastery/server.ts` returns, per topic: subject and topic IDs, title, state, estimate, evidence level, coverage, last assessed and last studied dates, review due date and status, `needsInitialAssessment` (separating unassessed from weak topics), prerequisite topic IDs and available resources (notes, flashcards, number of assessments).

## Limitations

Learning objectives are not linked to questions. Difficulty and skill are model-assigned labels. Attempt recency uses order rather than elapsed time. AI-marked evidence carries the marker's uncertainty. Mastery is computed per request; if data grows large, caching or stored snapshots can be added without changing the formula.

## Learning activity (Profile heatmap)

The Profile heatmap and activity counts use persisted study records only (`src/lib/activity/events.ts`). One activity is a completed notes session, one flashcard session (dated by completion, or by its last rating if unfinished; its card ratings are listed but not counted separately), or one submitted quiz or diagnostic attempt. Each record counts once. Generation, marking, mastery calculations and page views are not activity. Days follow the profile time zone (UTC if unset). Activity shows what was done; it never changes mastery. Study time is not shown because it is not measured reliably. The demo keeps its labelled sample history.
