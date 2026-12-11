# Gamification (Milestone 6A)

XP, levels, streaks and achievements reward completed study and consistency. They are **derived on the server** from records students cannot write directly, so there is no gamification table, no migration and nothing the browser can raise. XP is entirely separate from mastery, and nothing here changes the planner.

| Source record | Written by | Counts as |
| --- | --- | --- |
| `resource_sessions` with `completed_at` (notes) | `complete_resource_session` RPC | Notes activity |
| `resource_sessions` with `completed_at` (flashcards) | `complete_resource_session` RPC | Flashcard session |
| `assessment_attempts` with `submitted_at` | `submit_assessment_attempt` RPC | Practice quiz or diagnostic |
| `planned_sessions` status `completed`, plus matching activity above | `sync_study_plan` (evidence-based) | Daily plan completion |

All four tables are select-only for `authenticated` under owner RLS. Reads use the ordinary user client and filter by `owner_id`. Rules live in `src/lib/gamification/rules.ts`; server reads in `src/lib/gamification/server.ts`; the demo adapter in `src/lib/gamification/demo.ts`; shared presentation in `src/components/progress-summary.tsx`.

## XP

| Completed activity | XP |
| --- | --- |
| Notes reviewed | 10 |
| Flashcard session finished (every card rated) | 15 |
| Practice quiz submitted | 20 |
| Diagnostic submitted | 30 |
| Every session planned for a day completed on or before that day | 20 bonus |

- One award per activity type, per topic (notes, flashcards) or assessment (quizzes, diagnostics), per local day. Repeats that day stay in history with 0 XP, so refreshes, re-completion and retries cannot farm XP. Revisiting the topic on a later day earns again, which keeps spaced repetition worthwhile.
- Quizzes and diagnostics earn at submission only. Written-answer marking (AI or rubric) creates no event, so there is no second award.
- Generation, regeneration, editing, page visits, card flips, individual ratings and unfinished flashcard sessions earn nothing. Unfinished sessions still appear on the heatmap.
- Plan bonus (one per day at most): the day needs at least one planned session, none skipped, and every session marked completed by the server's evidence-based sync. Plan rows alone are never trusted: **every scheduled activity must also be matched by a completed, XP-eligible activity** for the same topic (a quiz linked to the topic, for quiz activities) on that local day, after the session was created. Partial, late, missed or skipped days earn no bonus; the activities themselves still earn their own XP.

## Levels

Reaching level *n* + 1 from level *n* needs 100 × *n* XP: level 2 at 100 XP, level 3 at 300, level 4 at 600, level 5 at 1,000 (cumulative 50 × *n* × (*n* − 1)).

## Streaks

- A study day has at least one completed, XP-eligible activity in the student's profile time zone (the heatmap's day boundaries).
- Days with no minutes in the weekly routine are rest days: they neither break nor extend a streak. Studying on a rest day still counts. Without a routine, or with an all-zero routine, every day is an ordinary day.
- Today never breaks a streak; the Profile prompts "study today to extend it".
- The longest streak uses the same rules over the whole history.

## Achievements

First steps (first completed activity), Card by card (first flashcard session), Put to the test (first practice quiz), Starting point (first diagnostic), Plan complete (first daily plan bonus), Steady rhythm (a 3-day streak) and Broad learner (activities in two subjects). Each shows the local date it was first earned. Because they are derived, they cannot unlock twice.

## Feedback

The resource `complete` and assessment `submit` routes return a `reward` computed on the server after the evidence is recorded: XP earned (or "already counted today"), a newly earned plan bonus, a level reached and new achievements. They sync the plan first, so finishing the last activity of the day reports its bonus immediately. A reward failure never affects the completion. Home's Daily progress card states the plan bonus in one line.

## Demo

The demo shows the same card, labelled **Sample progress**: the sample XP and streaks plus XP for activities completed in this browser on the fixed demo day, using the same reward table and level rule. Nothing is persisted beyond the demo's browser storage.

## Plan bonus integrity

Session status, `done` and `completed_at` are written only by the security-definer `sync_plan`, from activity recorded after the session was created; `save_study_plan` inserts `planned` sessions and accepts no status. A student calling the plan RPC directly can only choose their own workload, as a short routine already allows, and cannot earn the bonus without completing every scheduled activity that day. Skipping sessions forfeits the bonus instead of shrinking the day, and a completion is matched to its own topic, day and creation time. No migration or permission change is needed. Covered by the regression test in `tests/gamification.test.ts`.

## Limitations (accepted for the MVP)

- Historical rest days use the current routine, not the routine in force on past days.
- Derived values follow the records: deleting a subject (and its sessions or attempts by cascade) removes the related XP and achievements.
- Lifetime Profile statistics read the retained activity history on each visit. Fine at current volumes; a cached summary can be added later.
