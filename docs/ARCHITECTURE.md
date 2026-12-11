# Architecture and algorithms

Studyspace is a single Next.js App Router application in strict TypeScript, backed by Supabase (Auth, PostgreSQL and Storage) and a server-only, OpenAI-compatible inference client for Fireworks AI. Mastery, planning and gamification are deterministic TypeScript modules with no AI involved. AI is used only for topic analysis, resource and assessment generation, and written-answer marking, and only when a signed-in student explicitly asks for it.

## System overview

<!-- diagram: system-architecture -->
```mermaid
flowchart TB
  subgraph Browser["Browser"]
    direction LR
    UI["Pages and shared components<br/>Home, Study, Subjects, Calendar, Profile"] --> DE["Demo adapter<br/>demo-engine.ts"] --> LS[("Browser storage<br/>demo state")]
  end
  subgraph Next["Next.js on Node.js"]
    direction LR
    PX["Proxy: session refresh,<br/>protected /account routes"] --> RSC["Server Components<br/>and Server Actions"] --> ENG["Mastery, planner and<br/>gamification engines"]
    RH["Route Handlers: materials,<br/>analysis, resources, assessments"] --> INF["Inference client<br/>(server-only) + Zod"]
    RH --> WK["PDF.js worker thread"]
  end
  subgraph SB["Supabase"]
    direction LR
    AU["Auth"] ~~~ PG[("PostgreSQL<br/>RLS and security-definer functions")] ~~~ ST[("Storage<br/>private study-materials bucket")]
  end
  FW["Fireworks AI<br/>chat completions"]
  Browser -->|"/account pages and API requests"| Next
  Next -->|"user session, publishable key"| SB
  Next -->|"explicit AI actions"| FW
```

| Location | Responsibility |
| --- | --- |
| `src/app/(demo)`, `src/components/provider.tsx`, `src/lib/demo*.ts` | Browser-local demo, sample data and the demo adapter |
| `src/app/(personal)/account`, `src/app/personal/actions.ts`, `src/lib/personal-data.ts` | Protected personal pages, onboarding and server mutations |
| `src/proxy.ts`, `src/lib/account-auth.ts`, `src/lib/account-identity.ts`, `src/lib/supabase` | Sessions, protected routes, sign-in return path, Supabase clients |
| `src/lib/materials`, `scripts/material-pdf-worker.mjs` | Upload validation, private Storage, extraction and chunking |
| `src/lib/analysis` | Topic analysis: source selection, reservations, validation, confirmation |
| `src/lib/learning-resources`, `src/lib/assessments` | Notes, flashcards, quizzes, diagnostics and marking |
| `src/lib/mastery`, `src/lib/planner`, `src/lib/gamification`, `src/lib/activity` | Deterministic engines and activity derivation |
| `src/lib/inference/server.ts` | Shared provider transport (timeouts, no retries, sanitised errors) |
| `supabase/migrations`, `supabase/tests` | Additive schema with RLS and functions; disposable-database test suites |

## Shared demo and personal presentation

Both modes render the same presentation components with different data sources, and neither mode can reach the other's data.

<!-- diagram: demo-and-personal -->
```mermaid
flowchart TB
  subgraph DemoMode["Demo (no account)"]
    direction LR
    D1["Sample subjects, resources<br/>and question bank"] --> D3["syncDemo: real topicMastery<br/>and buildPlan on demo evidence"]
    D2[("Browser storage")] --> D3
  end
  subgraph Personal["Personal workspace"]
    direction LR
    P2[("Supabase: owner-scoped<br/>tables and Storage")] --> P3["readMastery, ensurePlan,<br/>readGamification on the server"] --> P1["Server Components<br/>and actions"]
  end
  subgraph Shared["Shared presentation components"]
    direction LR
    C1["home-view, calendar-view,<br/>study-layout, subject-view"] ~~~ C2["knowledge-map, quiz-question,<br/>mastery-view, mastery-trend"] ~~~ C3["activity-heatmap,<br/>progress-summary, header"]
  end
  DemoMode -->|"demo data"| Shared
  Personal -->|"personal data"| Shared
```

What the demo uses for real and what is sample or simulated:

| Real engine behaviour in the demo | Sample or simulated in the demo |
| --- | --- |
| Mastery estimates (`topicMastery`, `subjectSummary`) from evidence | A small, labelled history of earlier sample quiz marks |
| The seven-day plan (`buildPlan`), replanned after every change; started, finished and moved sessions are kept | A fixed sample date (Thursday 10 December 2026) |
| Automatic marking of objective questions, partial credit and quiz scoring | Authored sample notes, flashcards and question bank (no generation) |
| Activity heatmap, XP rules and level rule | Written answers are self-assessed with labelled simulated feedback and do not count towards mastery |
| | Sample topic-analysis suggestions; materials are previewed, not uploaded |
| | Profile streaks and earlier XP history are sample values |

## Authentication, ownership and security

<!-- diagram: security-boundaries -->
```mermaid
flowchart TB
  V["Visitor"] -->|"/, /study, /subjects …"| DEMO["Demo pages<br/>browser storage only"]
  V -->|"/account/…"| PX["Proxy refreshes the<br/>Supabase session cookie"]
  PX --> REQ{"requireAccount:<br/>signed in?"}
  REQ -->|"no"| LOGIN["/login?notice=required&next=…<br/>(next must be a same-site /account path)"]
  LOGIN -->|"sign in"| REQ
  REQ -->|"yes"| SRV["Server Components, actions<br/>and Route Handlers"]
  SRV -->|"user-scoped client<br/>(publishable key + user session)"| DB[("PostgreSQL")]
  DB --- RLS["RLS: owner_id = auth.uid()<br/>tables are read-only to clients;<br/>writes via owner-checking functions;<br/>anon has no access"]
  SRV --> ST[("Private Storage<br/>owner-registered paths, no upsert")]
  SRV -->|"server-only key"| AI["Inference provider"]
  KEYS["Answer keys: no client grant;<br/>released only by checking or<br/>reviewing a submitted attempt"] --- DB
```

- **No service-role key** is used anywhere in the application. Every request uses the publishable key with the signed-in user's session.
- **Ownership.** Composite foreign keys keep every child record (topics, chunks, resources, attempts, sessions) inside its owner's subject. Functions derive the owner from `auth.uid()`, never from client input.
- **Sign-in return.** Signing in returns the student to the protected page they requested. Only same-site `/account` paths are accepted, so the return path cannot be used as an open redirect.
- **Untrusted content.** Uploaded text and model output are treated as data, validated with Zod and rendered as text or sanitised content.
- Recorded verification results are in [security verification](SECURITY_VERIFICATION.md).

## Documents and knowledge organisation

<!-- diagram: document-processing -->
```mermaid
flowchart TB
  IN["Digital PDF or UTF-8 text file (3 MiB max),<br/>or pasted text"] --> VAL["Validate type, size, bytes and hash;<br/>check the subject belongs to the student"]
  VAL --> SAVE["Store under a registered private path<br/>(Storage) and register the document"]
  SAVE --> EXT["Extract text: PDF.js worker<br/>(40 pages, 15 s) or UTF-8 decode"]
  EXT --> CH["Deterministic overlapping chunks<br/>with page and character offsets"]
  CH --> SEL["Student selects up to 3 documents<br/>(18 chunks, 14,000 characters)"]
  SEL --> AN["AI topic analysis:<br/>one bounded request"]
  AN --> VAL2["Zod schema and source-membership<br/>checks on every citation"]
  VAL2 --> DRAFT["Saved, editable draft"]
  DRAFT --> REV["Student edits, excludes<br/>and confirms"]
  REV --> MAP["Atomic confirmation: topics, prerequisite<br/>and related links, source links"]
  MAP --> GEN["Source-grounded notes, flashcards<br/>and questions with citations"]
```

Extraction keeps page numbers and offsets, so every generated citation opens the exact source passage. Scanned PDFs have no text layer and are rejected with advice to use a digital copy or paste text. Details: [materials](MATERIALS.md) and [topic analysis](TOPIC_ANALYSIS.md).

## Assessment and marking

<!-- diagram: assessment-marking -->
```mermaid
flowchart TB
  GEN["Generate a practice quiz or diagnostic<br/>(AI, cited, Zod-validated; keys stored privately)"] --> ATT["Start an attempt"]
  ATT --> ANS["Student answers<br/>(saved as they go)"]
  ANS -->|"practice: Check answer"| CHK["Mark that question<br/>and reveal feedback"]
  ANS -->|"Submit"| OBJ["Deterministic marking of objective parts<br/>(including multiple-select partial credit)"]
  CHK --> ANS
  OBJ --> W{"Written parts?"}
  W -->|"no"| RES["Saved results and feedback"]
  W -->|"yes"| PEND["Awaiting marking<br/>(not counted)"]
  PEND -->|"Mark written answers"| RULE["Rules first: non-answers 0,<br/>exact model answer full marks"]
  RULE --> AIM["AI-assisted rubric marking<br/>(batches of up to 4 answers)"]
  AIM --> RV{"Rubric validation:<br/>criteria match, marks within limits"}
  RV -->|"valid"| RES
  RV -->|"invalid or failed"| FAIL["Stays pending with a reason;<br/>Retry marking"]
  FAIL -->|"Retry marking"| AIM
  RES --> EV["Marked answers become<br/>learning evidence"]
  EV --> MAS["Mastery recalculated on next read"]
```

Diagnostics hide answers until submission; practice quizzes can reveal each answer after it is checked. Marks are a study guide, not an official mark scheme. Details: [assessments](ASSESSMENTS.md).

## Which operations use AI

| Operation | AI? | Notes |
| --- | --- | --- |
| Topic analysis | Yes | One request per analysis; explicit student action; draft needs confirmation |
| Notes, flashcards, quizzes, diagnostics | Yes | Explicit generation; cited to linked passages; editable or versioned |
| Written-answer marking | Yes, after rules | Explicit "Mark written answers"; criterion-level results |
| Objective marking, partial credit | No | Database functions with private answer keys |
| Mastery, evidence confidence, review dates | No | `src/lib/mastery/engine.ts` |
| Study plan, priorities, activities, capacity | No | `src/lib/planner/engine.ts` |
| XP, levels, streaks, achievements | No | `src/lib/gamification/rules.ts` |
| Demo | No | Authored samples, real deterministic engines, simulated written feedback |

All AI calls go through `src/lib/inference/server.ts`. It uses the OpenAI SDK against the Fireworks Chat Completions API, sends a JSON Schema derived from a Zod object, and validates the response again with Zod. It applies a 30-second timeout, makes no automatic retries, uses no shared fetch cache and returns sanitised errors. All AI features are switched on together by the server-only `STUDYSPACE_TOPIC_ANALYSIS_ENABLED=1`. See [inference](INFERENCE.md).

## Usage limits and duplicate protection

| Area | Limits (enforced in PostgreSQL) |
| --- | --- |
| Topic analysis | 1-minute cooldown; 3 reservations per account per rolling day (up to 10 with an allowance) and 20 globally; one active run per account and two globally |
| Generation (notes, flashcards, quizzes, diagnostics, marking runs) | 15-second cooldown; 8 per account per rolling day by default (`resource_daily_limit`, 1–40) and 60 globally; one active per account and three globally |
| Written marking | Up to 12 answers per run, in at most 3 requests of up to 4; at most 4 marking runs per attempt |

Requests that provably never reached the provider (`not_sent`) do not count. Several mechanisms prevent duplicates:

- Identical generation requests reuse the saved result.
- Flashcard ratings carry a request identifier, so a repeated rating is ignored.
- Attempts are submitted once.
- The plan is saved with a revision check, so two concurrent refreshes cannot both apply.
- Gamification awards are derived and capped per activity, topic or assessment, and day.

## Mastery calculation

`mastery-v1`, in `src/lib/mastery/engine.ts`. Full rationale and scenarios: [mastery](MASTERY.md).

- **Evidence:** marked answer parts from submitted quizzes and diagnostics. Pending, unanswered, notes and flashcards are not evidence. Each attempt, question and part counts once.
- **Estimate:** the newest five attempts are combined, each earlier attempt weighted ×0.6 relative to the next newer one. Within an attempt, each mark is weighted by difficulty (Easy 1, Medium 1.25, Hard 1.5, unknown 1) and by marking type (automatic 1, AI-assisted 0.85). Mastery = weighted marks gained ÷ weighted marks possible, rounded to a whole percentage.
- **States:** Strong ≥ 80, Progressing ≥ 60, Developing ≥ 40, otherwise Needs attention. A topic without evidence is **Unassessed**, never 0%.
- **Evidence confidence:**
  - Strong: at least 6 questions, 2 assessments and 3 skills.
  - Moderate: at least 3 questions.
  - Otherwise Limited.
  - Evidence older than 90 days lowers confidence one level, and a swing of more than 40 points between the two latest attempts caps it at Moderate.
- **Review due:** 3, 7, 14 or 30 days after the latest assessment, for Needs attention, Developing, Progressing and Strong respectively.
- **Subjects:** a subject's estimate is the mean of its assessed topics. A parent topic aggregates its subtopics only when at least half of them are assessed.

## Adaptive scheduling

`planner-v1`, in `src/lib/planner/engine.ts`. Full rules and worked scenarios: [planner](PLANNER.md), including the scheduling and session-lifecycle diagrams.

- **Priority** (0–1) = 0.35 × mastery gap + 0.30 × exam urgency + 0.15 × evidence gap + 0.15 × revision urgency + 0.05 × prerequisite importance.
  - **Mastery gap** is (100 − mastery) / 100, or 0.4 for an unassessed topic.
  - **Exam urgency** is 1 within 3 days of the exam, falling linearly to 0 at 42 days.
  - **Evidence gap** is 1 with no evidence, then 0.67, 0.33 and 0 for Limited, Moderate and Strong evidence.
  - **Revision urgency** rises over the 7 days before a review is due. It is 0.5 when most of at least four flashcard ratings are Again or Hard.
  - **Prerequisite importance** counts the dependents that are not yet secure, capped at 3.
- **Activities:** chosen by the topic's category; at most two per session.

  | Category | Activities |
  | --- | --- |
  | Unassessed | Notes and quiz, or flashcards and quiz if notes were reviewed in the last 14 days |
  | Needs attention | Notes and flashcards, or flashcards and quiz after recent notes |
  | Developing | Flashcards and quiz |
  | Progressing, or Strong with limited evidence | Quiz |
  | Review due | Flashcards and quiz, or flashcards only when Strong |
  | Secure | Flashcards |
  | Weak or unassessed prerequisite of a planned topic | Notes and flashcards |

  Planning estimates: notes 10, flashcards 8 and quiz 12 minutes.
- **Capacity:** each day's routine minutes, capped by the weekly limit per calendar week, minus fixed sessions. The minimum session is 10 minutes, and the student's preferred session length is used.
- **Placement and fairness:**
  - The horizon is seven days, and work is spread across the study days left before each topic's exam.
  - Each further session for a subject in the horizon multiplies its topics' priority by 0.75.
  - A topic repeats only after three days, at half priority, at most twice per horizon.
  - Topics below a priority of 0.08 leave the slot free for optional study.
  - A weak prerequisite is placed before its dependent where possible, but never blocks it.
- **Persistence:** `save_study_plan` replaces only planned, unmoved sessions from today onwards, under a revision check. Completed, in-progress, skipped, missed and moved sessions are kept. `sync_study_plan` marks progress from recorded evidence. Home, Guided Study and Calendar all read the same saved sessions.

## Gamification

Derived on the server from records students cannot write directly, with no table of its own. Full rules: [gamification](GAMIFICATION.md).

- **XP:** notes reviewed 10, flashcard session finished 15, practice quiz submitted 20, diagnostic submitted 30. Each activity type earns XP once per topic or assessment per local day. A day earns a 20 XP bonus when every planned session that day was completed on time, matched by genuine completions, with none skipped.
- **Levels:** level n needs 100 × n XP to reach level n + 1.
- **Streaks and achievements:** streaks count local days with completed activity, and routine rest days neither break nor extend them. There are seven one-off achievements. XP is separate from mastery.

## Data persistence

| Data | Where |
| --- | --- |
| Profiles, preferences, subjects, exams, topics and links | PostgreSQL ([schema](DATABASE_SCHEMA.md)) |
| Uploaded files | Private Storage bucket `study-materials` |
| Extracted text and chunks, analysis drafts and source links | PostgreSQL |
| Notes, flashcards (versioned), study sessions and ratings | PostgreSQL |
| Assessments, answer keys (no client access), attempts and answers | PostgreSQL |
| Study plan and planned sessions | PostgreSQL (written only by functions) |
| Mastery, XP, streaks and achievements | Derived on each read; not stored |
| Demo state | Browser storage (`study-workspace-demo-v2`) |
