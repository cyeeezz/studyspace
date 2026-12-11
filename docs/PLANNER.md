# Adaptive study planner

**Status:** implemented and accepted, with deterministic tests. No AI is used to plan, schedule or explain. The demo runs this same engine on its sample evidence.

<!-- diagram: scheduling-workflow -->
```mermaid
flowchart TB
  IN["Inputs per topic and student<br/>• mastery and state<br/>• evidence confidence and coverage<br/>• exam dates<br/>• routine minutes, weekly limit, session length<br/>• prerequisite links<br/>• review dates, recent notes, recall ratings<br/>• available notes, flashcards, quizzes, sources"]
  IN --> P["Priority per topic: weighted mastery gap,<br/>exam urgency, evidence gap, revision,<br/>prerequisite importance"]
  P --> A["Activities by category<br/>(at most two per session)"]
  A --> C["Capacity per day: routine minutes,<br/>weekly limit, minus fixed sessions"]
  C --> S["Place sessions: spread before exams,<br/>subject fairness, repeat gap,<br/>prerequisites first"]
  S --> SAVE["save_study_plan: replace only planned,<br/>unmoved sessions from today<br/>(revision check)"]
  SAVE --> DB[("planned_sessions")]
  DB --> H["Home"] & G["Guided Study"] & K["Calendar"]
  EV["New learning evidence:<br/>notes, flashcards, quiz attempts"] --> SYNC["sync_study_plan:<br/>done activities and status"]
  SYNC --> DB
  EV -->|"changes the inputs hash"| P
```

Completed, in-progress, skipped, missed and moved sessions are never rewritten. New evidence only changes the sessions that are still planned and eligible for replanning.

<!-- diagram: session-lifecycle -->
```mermaid
stateDiagram-v2
  [*] --> planned: save_study_plan
  planned --> in_progress: some assigned activities done
  planned --> completed: all assigned activities done
  in_progress --> completed: remaining activities done
  planned --> missed: date passed with no evidence
  missed --> in_progress: evidence recorded later
  missed --> completed: evidence recorded later
  planned --> skipped: Skip session
  missed --> skipped: Skip session
  planned --> planned: Move session (pinned)
  missed --> planned: Move session (pinned)
  planned --> [*]: replaced on replanning (only if not moved)
  completed --> [*]
  skipped --> [*]
```

An activity counts as done when, after the session was created, the student completed a notes or flashcard session for the topic or submitted an attempt on a quiz linked to it, in Guided or Free Study. Opening a session does not change its status. Moved sessions are pinned and planned around.

## What students see

Home, Calendar and Guided Study read one saved plan. Home shows today’s sessions, the next session (“Continue studying” opens it in Guided Study), daily progress, planned minutes against today’s routine minutes, upcoming exams and short plan notes. Calendar shows planned, in-progress, completed, missed and skipped sessions with exams, a daily “planned of available minutes” line, and Move and Skip. Guided Study opens an unfinished scheduled session, otherwise the next one, with its assigned activities, estimated minutes and reason; an **All subjects** tab follows the whole plan. Free study is unchanged and always available. Minutes are planning estimates, never recorded study time.

## How a plan is made (`src/lib/planner/engine.ts`, parameters in `plannerParams`)

1. **Priority per topic** (0–1) = 0.35 mastery gap + 0.30 exam urgency + 0.15 evidence gap + 0.15 revision urgency + 0.05 prerequisite importance.
   - *Mastery gap:* (100 − estimate) ÷ 100 from the 5A mastery engine. Unassessed topics are not zero: they use 0.4, which with their full evidence gap places them below topics with evidence of weakness and above Developing ones.
   - *Exam urgency:* the subject’s next exam; 1 within 3 days (and on exam day), falling linearly to 0 at 42 days; no exam or a past exam is 0.
   - *Evidence gap:* none 1, Limited 0.67, Moderate 0.33, Strong 0 (the 5A evidence levels).
   - *Revision urgency:* 1 once the 5A review date is due, rising over the 7 days before it. Mostly Again/Hard flashcard ratings (at least 4) raise it to 0.5; they never change mastery.
   - *Prerequisite importance:* dependents (direct or indirect, through prerequisite links only) that are not yet secure, capped at 3; 0 for secure topics.
   - The weights are the brief’s proposed starting values. They suit the MVP because estimated understanding and deadlines dominate, while thin evidence, due reviews and foundations still move topics up. They are not empirically calibrated.
2. **Categories** for activities and reasons: weak (Needs attention or Developing, with evidence), unassessed, high-but-thin evidence (Strong without Strong evidence), review due, progressing, secure.
3. **Activities** (first ones kept if a short slot cannot fit all; estimates notes 10, flashcards 8, quiz 12 minutes): unassessed → notes + quiz (an introduction, then evidence; no diagnostic required); Needs attention → notes + flashcards; Developing → flashcards + quiz; Progressing → quiz; high-but-thin → quiz; review due → flashcards (+ quiz unless Strong); secure → flashcards; a weak prerequisite placed first → notes + flashcards. Notes reviewed in the last 14 days are not reassigned to an unassessed topic. Pending written answers are noted in the reason. Missing resources keep the existing explicit Generate buttons; nothing is generated automatically.
4. **Capacity:** the routine’s minutes per weekday, capped by the weekly limit per calendar week (Monday–Sunday), minus completed, in-progress and moved sessions. Skipped and missed sessions use no time. Sessions use the preferred length, or a shorter session (at least 10 minutes) to fill a short slot. A plan never exceeds a day’s minutes; if moved sessions do, a warning says so.
5. **Allocation** over a rolling 7-day horizon starting today (the student’s time zone). Each day has a target: each wanted session (one per topic; two for weak or overdue topics) spread over the study days left before its deadline (its exam day, or the horizon end), rounded up to whole sessions. Topics are picked by priority × 0.75 per session already given to that subject (so one urgent subject cannot starve the rest; subjects without exams still get time) × 0.5 for a repeat (at least 3 days apart, at most 2 in the horizon). Topics are not planned after their subject’s exam. Below 0.08 a slot is left free for optional study. Ties: earlier deadline, subject name, topic order, id.
6. **Prerequisites:** only directed prerequisite links count; related links and the academic hierarchy do not. When a picked topic has a weak or unassessed prerequisite not yet planned, the prerequisite is placed first (“This topic supports …, so it comes first.”). If it cannot be placed, the dependent is still planned: nothing is blocked. Cycles are rejected by the database, and the walk uses a visited set.
7. **Reasons and warnings** come from the largest contributing factors, in plain sentences without scores or weights. Warnings cover no study time, overfilled days, topics that will not fit before an exam, and topics without material (these are not scheduled until material is added).

## Persistence and security (migration 9, `20261216000100_study_plan.sql`)

`study_plans` (one row per student: revision, inputs hash, summary) and `planned_sessions` (subject, topic, date, minutes, assigned and done activities, status, pinned, reason). Students can only read their own rows; there are no direct write grants. Writes go through security-definer functions that act on `auth.uid()` only:

- `sync_study_plan()` sets each session’s done activities and status from the student’s own saved records created since the session was planned: a completed notes or flashcard session for the topic, or a submitted attempt on a quiz linked to the topic (Guided or Free study). Opening a session records nothing; the browser cannot mark anything complete. Past sessions without evidence become **missed**.
- `save_study_plan(...)` replaces only automatically planned, not-started sessions from today; completed, in-progress, skipped, missed and moved sessions are kept. It refuses a stale revision and a start date other than the student’s today, ignores an identical inputs hash, and a unique index allows one live session per topic per day.
- `move_planned_session` (today to 60 days ahead; the session becomes pinned and is planned around) and `skip_planned_session`.

Statuses: planned, in progress, completed, skipped, missed.

## Recalculation policy (`src/lib/planner/server.ts`)

Each Home, Calendar or Study load runs the status sync, then hashes the planning inputs: topics and materials, mastery and evidence, exam dates, routine, prerequisite links, the student’s own session decisions, and the date. Only if the hash differs from the saved one (or the student presses **Refresh plan**) is a new plan built and saved, so ordinary reloads change nothing and the current session is not rearranged after each answer (mastery changes only when an attempt is submitted or marked). The first changed part gives a short note such as “Your plan was updated after new assessment or study results.” Existing accounts get their first plan on their next visit; onboarding’s final step previews the first week.

## Scenarios (synthetic, generated from the engine; today is Monday 14 December 2026)

### 1. New student, no diagnostic

- **Evidence:** Cells: not assessed; Respiration: not assessed; DNA: not assessed
- **Exams:** Biology no exam
- **Routine:** 60/60/60/60/60/0/0 min Mon–Sun, weekly cap 300, 25-min sessions
- **Priorities (internal, not shown to students):** Cells 0.29 (unassessed), Respiration 0.29 (unassessed), DNA 0.29 (unassessed)
- **Sessions:**<br>Mon 14 Dec · Cells · 25 min · notes + quiz — “You haven’t been assessed on this topic yet, so start with an introduction and a short quiz.”<br>Tue 15 Dec · Respiration · 25 min · notes + quiz — “You haven’t been assessed on this topic yet, so start with an introduction and a short quiz.”<br>Wed 16 Dec · DNA · 25 min · notes + quiz — “You haven’t been assessed on this topic yet, so start with an introduction and a short quiz.”
- **Capacity (planned/available minutes, Mon–Sun):** 25/60 25/60 25/60 0/60 0/60 0/0 0/0
- **Warnings:** none

### 2. Several subjects, different exam dates

- **Evidence:** Cells: Developing 55%, moderate evidence; Genes: Progressing 70%, moderate evidence; Algebra: Needs attention 30%, moderate evidence; Calculus: not assessed; Tudors: not assessed
- **Exams:** Biology exam Thu 17 Dec; Maths exam Wed 20 Jan; History no exam
- **Routine:** 60/60/60/60/60/0/0 min Mon–Sun, weekly cap 300, 25-min sessions
- **Priorities (internal, not shown to students):** Cells 0.51 (weak), Genes 0.45 (progressing), Algebra 0.33 (weak), Calculus 0.33 (unassessed), Tudors 0.29 (unassessed)
- **Sessions:**<br>Mon 14 Dec · Cells · 25 min · flashcards + quiz — “Your Biology exam is in 3 days (Thu 17 Dec).” Your assessment results show this topic needs more work.<br>Mon 14 Dec · Genes · 25 min · quiz — “Your Biology exam is in 3 days (Thu 17 Dec).” Your results suggest there is still room to improve.<br>Tue 15 Dec · Algebra · 25 min · notes + flashcards — “Your assessment results show this topic needs more work.”<br>Tue 15 Dec · Tudors · 25 min · notes + quiz — “You haven’t been assessed on this topic yet, so start with an introduction and a short quiz.”<br>Wed 16 Dec · Calculus · 25 min · notes + quiz — “You haven’t been assessed on this topic yet, so start with an introduction and a short quiz.”<br>Thu 17 Dec · Cells · 25 min · flashcards + quiz — “Your Biology exam is today.” Your assessment results show this topic needs more work.<br>Thu 17 Dec · Genes · 25 min · quiz — “Your Biology exam is today.” Your results suggest there is still room to improve.<br>Fri 18 Dec · Tudors · 25 min · notes + quiz — “You haven’t been assessed on this topic yet, so start with an introduction and a short quiz.”
- **Capacity (planned/available minutes, Mon–Sun):** 50/60 50/60 25/60 50/60 25/60 0/0 0/0
- **Warnings:** none

### 3. Limited daily availability (20 min on two days, weekly cap 40)

- **Evidence:** Cells: Needs attention 25%, moderate evidence; Genes: not assessed; DNA: not assessed
- **Exams:** Biology exam Fri 18 Dec
- **Routine:** 20/0/20/0/0/0/0 min Mon–Sun, weekly cap 40, 25-min sessions
- **Priorities (internal, not shown to students):** Cells 0.60 (weak), Genes 0.58 (unassessed), DNA 0.58 (unassessed)
- **Sessions:**<br>Mon 14 Dec · Cells · 20 min · notes + flashcards — “Your Biology exam is in 4 days (Fri 18 Dec).” Your assessment results show this topic needs more work.<br>Wed 16 Dec · Genes · 20 min · notes — “Your Biology exam is in 2 days (Fri 18 Dec).” You haven’t been assessed on this topic yet.
- **Capacity (planned/available minutes, Mon–Sun):** 20/20 0/0 20/20 0/0 0/0 0/0 0/0
- **Warnings:** 1 of 3 Biology topics won’t get a session before your exam on Fri 18 Dec with your current study time.

### 4. Weak prerequisite

- **Evidence:** Cell structure: Developing 45%, moderate evidence; Respiration: Needs attention 15%, moderate evidence
- **Exams:** Biology exam Mon 21 Dec
- **Routine:** 60/60/60/60/60/0/0 min Mon–Sun, weekly cap 300, 25-min sessions
- **Priorities (internal, not shown to students):** Cell structure 0.53 (weak), Respiration 0.62 (weak)
- **Sessions:**<br>Mon 14 Dec · Cell structure · 25 min · notes + flashcards — “This topic supports Respiration, so it comes first.” Your Biology exam is in 7 days (Mon 21 Dec). Your assessment results show this topic needs more work.<br>Tue 15 Dec · Respiration · 25 min · notes + flashcards — “Your assessment results show this topic needs more work.” Your Biology exam is in 6 days (Mon 21 Dec).<br>Thu 17 Dec · Cell structure · 25 min · flashcards + quiz — “Your Biology exam is in 4 days (Mon 21 Dec).” Your assessment results show this topic needs more work.<br>Fri 18 Dec · Respiration · 25 min · notes + flashcards — “Your assessment results show this topic needs more work.” Your Biology exam is in 3 days (Mon 21 Dec).
- **Capacity (planned/available minutes, Mon–Sun):** 25/60 25/60 0/60 25/60 25/60 0/0 0/0
- **Warnings:** none

### 5. High mastery, limited evidence

- **Evidence:** DNA: Strong 100%, limited evidence; Genes: Strong 92%, strong evidence
- **Exams:** Biology no exam
- **Routine:** 60/60/60/60/60/0/0 min Mon–Sun, weekly cap 300, 25-min sessions
- **Priorities (internal, not shown to students):** DNA 0.10 (high, thin evidence), Genes 0.03 (secure)
- **Sessions:**<br>Mon 14 Dec · DNA · 25 min · quiz — “Your results are strong, but a few more questions will confirm them.”
- **Capacity (planned/available minutes, Mon–Sun):** 25/60 0/60 0/60 0/60 0/60 0/0 0/0
- **Warnings:** none

### 6. Missed study day

- **Evidence:** Cells: not assessed; Genes: not assessed
- **Exams:** Biology exam Fri 18 Dec
- **Routine:** 60/60/60/60/60/0/0 min Mon–Sun, weekly cap 300, 25-min sessions
- **Priorities (internal, not shown to students):** Cells 0.58 (unassessed), Genes 0.58 (unassessed)
- **Sessions:**<br>Mon 14 Dec · Cells · 25 min · notes + quiz — “Your Biology exam is in 4 days (Fri 18 Dec).” You haven’t been assessed on this topic yet. It was planned for Fri 11 Dec but missed, so it has been rescheduled.<br>Tue 15 Dec · Genes · 25 min · notes + quiz — “Your Biology exam is in 3 days (Fri 18 Dec).” You haven’t been assessed on this topic yet.
- **Capacity (planned/available minutes, Mon–Sun):** 25/60 25/60 0/60 0/60 0/60 0/0 0/0
- **Warnings:** none

### 7. Assessment performance improves

- **Evidence:** Cells: Needs attention 20%, moderate evidence; Genes: Progressing 65%, moderate evidence
- **Exams:** Biology exam Thu 24 Dec
- **Routine:** 60/60/60/60/60/0/0 min Mon–Sun, weekly cap 300, 25-min sessions
- **Priorities (internal, not shown to students):** Cells 0.58 (weak), Genes 0.42 (progressing)
- **Sessions:**<br>Mon 14 Dec · Cells · 25 min · notes + flashcards — “Your assessment results show this topic needs more work.” Your Biology exam is in 10 days (Thu 24 Dec).<br>Tue 15 Dec · Genes · 25 min · quiz — “Your Biology exam is in 9 days (Thu 24 Dec).” Your results suggest there is still room to improve.<br>Thu 17 Dec · Cells · 25 min · notes + flashcards — “Your assessment results show this topic needs more work.” Your Biology exam is in 7 days (Thu 24 Dec).
- **Capacity (planned/available minutes, Mon–Sun):** 25/60 25/60 0/60 25/60 0/60 0/0 0/0
- **Warnings:** none
- **Then, after a strong quiz on Cells:**<br>Mon 14 Dec · Genes · 25 min · quiz — “Your Biology exam is in 10 days (Thu 24 Dec).” Your results suggest there is still room to improve.<br>Tue 15 Dec · Cells · 25 min · quiz — “Your Biology exam is in 9 days (Thu 24 Dec).” Your results suggest there is still room to improve.
  - Priorities: Cells 0.35 (high, thin evidence), Genes 0.42 (progressing)
  - Warnings: none

### 8. Available study time changes

- **Evidence:** Topic A: not assessed; Topic B: not assessed; Topic C: not assessed; Topic D: not assessed
- **Exams:** Biology exam Tue 22 Dec
- **Routine:** 60/60/60/60/60/0/0 min Mon–Sun, weekly cap 300, 25-min sessions
- **Priorities (internal, not shown to students):** Topic A 0.55 (unassessed), Topic B 0.55 (unassessed), Topic C 0.55 (unassessed), Topic D 0.55 (unassessed)
- **Sessions:**<br>Mon 14 Dec · Topic A · 25 min · notes + quiz — “Your Biology exam is in 8 days (Tue 22 Dec).” You haven’t been assessed on this topic yet.<br>Tue 15 Dec · Topic B · 25 min · notes + quiz — “Your Biology exam is in 7 days (Tue 22 Dec).” You haven’t been assessed on this topic yet.<br>Wed 16 Dec · Topic C · 25 min · notes + quiz — “Your Biology exam is in 6 days (Tue 22 Dec).” You haven’t been assessed on this topic yet.<br>Thu 17 Dec · Topic D · 25 min · notes + quiz — “Your Biology exam is in 5 days (Tue 22 Dec).” You haven’t been assessed on this topic yet.
- **Capacity (planned/available minutes, Mon–Sun):** 25/60 25/60 25/60 25/60 0/60 0/0 0/0
- **Warnings:** none
- **Then, after cutting the routine to 25 minutes on Mon/Wed:**<br>Mon 14 Dec · Topic A · 25 min · notes + quiz — “Your Biology exam is in 8 days (Tue 22 Dec).” You haven’t been assessed on this topic yet.<br>Wed 16 Dec · Topic B · 25 min · notes + quiz — “Your Biology exam is in 6 days (Tue 22 Dec).” You haven’t been assessed on this topic yet.
  - Priorities: Topic A 0.55 (unassessed), Topic B 0.55 (unassessed), Topic C 0.55 (unassessed), Topic D 0.55 (unassessed)
  - Warnings: 2 of 4 Biology topics won’t get a session before your exam on Tue 22 Dec with your current study time.

## Limitations (carried forward)

The weights and activity rules are reasoned defaults, not validated against outcomes. Time of day is not modelled, so today’s capacity is the whole day’s routine. Evidence counts toward a session only if recorded after the session was planned. Estimated minutes are not compared with actual time. The demo keeps its seeded sample plan, shown through the same components, rather than running this engine. Plans cover 7 days and roll forward daily; Calendar shows saved sessions only.

Recorded for final demonstration improvements: run the demo plan through this engine from its sample evidence instead of seeded tasks. When a plan cannot be made, Home and setup name the first missing requirement (a subject, study time, topics, or learning material for those topics) with a link to fix it. If a saved plan that should contain sessions is not visible after saving, the server logs error codes and counts (no personal data) as `[planner]` warnings, to identify the cause of the empty first plan seen once on the owner's account.
