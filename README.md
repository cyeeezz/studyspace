# Studyspace

**Less pressure. More progress.**
**Less planning. More learning.**

**The Empathetic AI Hackathon · Phase 3**

[Live application](https://studyspace-beta-lovat.vercel.app) · [Public demo](https://studyspace-beta-lovat.vercel.app/demo) · [Final pitch presentation (18 December)](docs/submission/Studyspace_Final_Pitch.pptx) · [Comprehensive Phase 3 presentation](docs/submission/Studyspace_Presentation.pptx) · [Product video](docs/submission/Studyspace_Product_Video.mp4) · [Submission guide](docs/submission/README.md)

The 18 December pitch deck has 12 main slides and 18 appendix slides. The comprehensive Phase 3 deck contains the full submission presentation.

Studyspace is an adaptive revision workspace. Students bring their own notes, Studyspace organises them into a knowledge map, turns them into source-grounded study resources, measures understanding through marked practice, and keeps a short study plan that adapts as new evidence arrives.

[![Studyspace Home with today's adaptive plan. Select to open the product video.](docs/assets/screenshots/home-plan.png)](docs/submission/Studyspace_Product_Video.mp4)

## The problem

Revision planning is hard to do well. Students juggle several subjects and exam dates. They often reread notes instead of testing themselves, and rarely know which topics are actually weak. Generic timetables ignore what a student already knows, and AI chat tools produce material with no link back to the student's own sources and no record of progress.

PISA 2022 students across OECD countries reported an average of 1.5 hours of homework per day in a typical school week. Malaysia was among systems reporting relatively high mathematics anxiety. These observations inform the learner problem and do not measure Studyspace’s effects. [Research references](docs/submission/REFERENCES.md#education-and-responsible-ai)

## Who it is for

Students revising for exams across several subjects who want a study plan grounded in their own materials and their own assessment results, rather than a generic timetable.

## What Studyspace does

- **Subjects, exams and a knowledge map.** Organise topics with prerequisite and related links on an interactive map that shows estimated mastery.
- **Private learning materials.** Upload digital PDFs or text files, or paste notes. Text is extracted with page references and stays private to its owner.
- **Source-grounded topic analysis.** AI suggests topics and relationships with citations to the student's own passages. Nothing changes the map until the student reviews and confirms it.
- **Notes and flashcards.** Compiled notes and flashcard decks are generated from the linked material, with clickable source citations, and can be edited.
- **Practice quizzes and optional diagnostics.** Eight question formats, practice and exam modes, automatic marking for objective questions, and AI-assisted rubric marking for written answers.
- **Estimated mastery.** A deterministic estimate per topic, with an evidence-confidence level, from marked answers only.
- **Adaptive planning.** A deterministic seven-day plan that respects exam dates, daily availability, weekly limits and prerequisites, and explains each recommendation.
- **Guided and Free Study.** Follow the planned session, or study any topic or combination of topics independently.
- **Progress.** XP, levels, study streaks, achievements and an activity heatmap, kept separate from mastery.

<table>
<tr><td><img src="docs/assets/screenshots/knowledge-map-mastery.png" alt="Knowledge map showing Mathematics topics, a prerequisite link and estimated mastery on each node"></td>
<td><img src="docs/assets/screenshots/guided-study-flashcards.png" alt="Guided Study session for Differentiation with flashcard review and the planned session list"></td></tr>
<tr><td><img src="docs/assets/screenshots/quiz-results.png" alt="Quiz results showing automatically awarded, self-assessed and pending marks"></td>
<td><img src="docs/assets/screenshots/profile-progress.png" alt="Profile with level, XP progress, streaks and achievements"></td></tr>
</table>

More screenshots are in [docs/assets/screenshots](docs/assets/screenshots).

## The adaptive learning cycle

<!-- diagram: learning-cycle -->
```mermaid
flowchart TB
  subgraph Prepare["1 · Prepare your materials"]
    direction LR
    A["Upload PDF or text,<br/>or paste notes"] --> B["Extract text with<br/>page references"] --> C["AI topic analysis<br/>with citations"] --> D["Review and<br/>confirm topics"]
  end
  subgraph Learn["2 · Learn and practise"]
    direction LR
    E["Knowledge map"] --> F["Notes and<br/>flashcards"] --> G["Quizzes and optional<br/>diagnostic"] --> H["Automatic and<br/>AI-assisted marking"]
  end
  subgraph Adapt["3 · Adapt"]
    direction LR
    I["Estimated mastery and<br/>evidence confidence"] --> J["Adaptive seven-day<br/>study plan"]
  end
  Prepare --> Learn
  Learn -->|"marked answers become evidence"| Adapt
  Adapt -.->|"next sessions target the weakest<br/>and most urgent topics"| Learn
```

Eligible marked evidence can update mastery and future revision sessions. Replanning preserves started, completed, moved, skipped and missed sessions.

## Empathy and learner control

The planner uses the student’s available minutes, rest days and exam dates. Students can skip the diagnostic, confirm or edit suggested topics, move sessions, or choose Free Study. Estimated mastery shows evidence confidence, including when a topic is unassessed. Constructive feedback gives students something to revisit. XP and streaks track activity separately, and streaks can still create pressure.

The optional **Essential Tour** introduces the workspace in 14 steps across seven chapters. Each step focuses on the decision or control the learner needs at that point. Detailed contextual feature guides stay in **? Help**, where learners can resume or restart guidance at their own pace. Personal accounts get short prompts during initial setup. The tour can open existing views and reveal a flashcard without starting a session, submitting work or calling AI. [User guide](docs/USER_GUIDE.md#choose-how-much-guidance-you-want)

Personal AI requests can send selected source excerpts and task-specific context to Fireworks. Review gates, source membership checks, rubric validation, quotas and cooldowns help control these requests. Owner-scoped database access and private Storage protect learners’ workspaces. Generated content and marks still require review. [Responsible AI and verification](docs/submission/RESPONSIBLE_AI.md)

## Recommended judge walkthrough

Open the [public demo](https://studyspace-beta-lovat.vercel.app/demo), which needs no account. Check Maya’s calendar, complete an objective Mathematics quiz and inspect the resulting evidence and plan. Try moving a session or opening Free Study. The demo uses sample materials and history with working rules. Its simulated self-assessment does not contribute to mastery. [Walkthrough and alternative scenarios](docs/submission/USER_SCENARIOS.md)

## Architecture at a glance

<!-- diagram: architecture-overview -->
```mermaid
flowchart TB
  subgraph Browser["Browser"]
    direction LR
    UI["Studyspace interface<br/>(shared demo and personal components)"] --- Demo["Demo: browser storage and<br/>the same deterministic engines"]
  end
  subgraph Server["Next.js server on Node.js"]
    direction LR
    Pages["Server Components, Server Actions<br/>and Route Handlers"] --> Engines["Deterministic engines:<br/>mastery, planner, gamification"]
    Pages --> AI["Server-only inference client<br/>with Zod validation"]
    Pages --> PDF["PDF.js extraction<br/>worker"]
  end
  subgraph Supabase["Supabase"]
    direction LR
    Auth["Auth"] ~~~ DB[("PostgreSQL with RLS<br/>and transactional functions")] ~~~ Store[("Private Storage")]
  end
  LLM["Fireworks AI"]
  Browser -->|"personal pages and requests"| Server
  Server -->|"user-scoped client"| Supabase
  Server -->|"explicit AI actions only"| LLM
```

Details: [architecture and algorithms](docs/ARCHITECTURE.md).

## Market and team

The initial market is Malaysian SPM learners. The approved model starts with 420,879 registered 2026 candidates, assumes 63,132 serviceable learners and models 1,000 paid learners in year three. Proposed options are capped free study, an RM15/month family upgrade and RM90 per institutional seat per year. The year-three scenario remains below break-even after modelled labour. [Assumptions, competitors, Business Model Canvas and expansion](docs/submission/BUSINESS_PLAN.md)

Yee Zhi handles Product & engineering. The presentation lists Kie-Ran for Business & strategy, Kay Lee for UX & storytelling, and Khaira for Responsible AI & QA. [Team responsibilities](docs/submission/TEAM.md) · [AI use log](docs/submission/AI_USE_LOG.md) · [Media credits](docs/submission/MEDIA_CREDITS.md)

| Technology | Role |
| --- | --- |
| Next.js (App Router), React, strict TypeScript | Application, server rendering, Server Actions and Route Handlers |
| Tailwind CSS, Lucide | Styling and icons |
| React Flow, Recharts | Interactive knowledge map; mastery trend chart |
| Supabase Auth, PostgreSQL, Storage | Accounts, row-level-secured data and transactional functions, private files |
| OpenAI SDK with Fireworks AI | Server-side calls to an OpenAI-compatible chat completions API |
| Zod | Validation of inputs and of all model output |
| PDF.js | Text extraction from digital PDFs in a Node worker |
| Vitest, Playwright | Unit, flow and browser tests |

## Getting started

Open `http://localhost:3000` for the welcome page. Signed-in visitors go straight to their personal Home. Try the public demo at `http://localhost:3000/demo` with no configuration.

```powershell
git clone https://github.com/cyeeezz/studyspace.git
cd studyspace
npm ci
npm run dev
```

Personal accounts need a Supabase project and environment variables. See the [setup guide](docs/SETUP.md).

## Documentation

| Guide | Contents |
| --- | --- |
| [Demo guide](docs/DEMO_GUIDE.md) | The optional Essential Tour and a 2–3 minute adaptive planning demonstration |
| [Phase 3 submission](docs/submission/README.md) | Submission assets, judge walkthrough, business plan, safeguards, team and sources |
| [User guide](docs/USER_GUIDE.md) | Using Studyspace from first visit to revision |
| [Setup](docs/SETUP.md) | Local development, Supabase, migrations and tests |
| [Deployment](docs/DEPLOYMENT.md) | Production configuration, checks and remaining manual steps |
| [Architecture and algorithms](docs/ARCHITECTURE.md) | System design, AI and deterministic boundaries, security |
| [Mastery](docs/MASTERY.md) · [Planner](docs/PLANNER.md) · [Gamification](docs/GAMIFICATION.md) | Formulas, parameters and worked scenarios |
| [Database schema](docs/DATABASE_SCHEMA.md) | Tables, relationships and migrations |
| [Materials](docs/MATERIALS.md) · [Topic analysis](docs/TOPIC_ANALYSIS.md) · [Learning resources](docs/LEARNING_RESOURCES.md) · [Assessments](docs/ASSESSMENTS.md) · [Inference](docs/INFERENCE.md) | Subsystem details and limits |
| [Security verification](docs/SECURITY_VERIFICATION.md) | Recorded isolation and permission checks |
| [Limitations](docs/LIMITATIONS.md) | Known limitations and future improvements |

## Testing and security

- `npm run lint`, `npm run typecheck`, `npm test` (Vitest) and `npm run build`. Browser tests use Playwright (`npm run test:e2e`). Personal-account browser tests run against a disposable local PostgreSQL and PostgREST fixture with mocked authentication and inference. See [setup](docs/SETUP.md#tests).
- Routine tests never call the AI provider. Inference is mocked.
- Every private table uses row-level security scoped to the signed-in owner. Writes that span records go through database functions that check ownership. Learning materials live in a private Storage bucket. Answer keys are never sent to the browser before an answer is checked or submitted. The inference key is server-only, and the demo never calls inference or reads account data.
- Recorded results are in [security verification](docs/SECURITY_VERIFICATION.md). The hosted schema and study-plan isolation checks passed before release; remaining production steps are in [deployment](docs/DEPLOYMENT.md#remaining-manual-actions-before-release).

## Known limitations

Studyspace is a hackathon MVP. AI-generated notes, questions and written-answer marks can contain errors and should be reviewed. Estimated mastery is a guide from the student's own marked practice; it is not an examination grade or a prediction of exam results. Scanned PDFs need a digital copy or pasted text. The demo runs on a fixed sample date with sample evidence. See [limitations and future improvements](docs/LIMITATIONS.md).

## Licence

No open-source licence has been chosen for this repository yet. Third-party packages keep their own licences, listed in `package-lock.json`.
