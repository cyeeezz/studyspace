# Studyspace

**Less planning. More learning.**

Studyspace is an adaptive revision workspace. Students bring their own notes, Studyspace organises them into a knowledge map, turns them into source-grounded study resources, measures understanding through marked practice, and keeps a short study plan that adapts as new evidence arrives.

> **Live application:** _deployment link to be added after release_ · **No account needed:** the built-in demo opens with a populated sample workspace.

![Studyspace Home with today's adaptive plan](docs/assets/screenshots/home-plan.png)

## The problem

Revision planning is hard to do well. Students juggle several subjects and exam dates. They often reread notes instead of testing themselves, and rarely know which topics are actually weak. Generic timetables ignore what a student already knows, and AI chat tools produce material with no link back to the student's own sources and no record of progress.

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

Every new marked answer updates the mastery estimate, and the plan's future sessions adapt. Completed and started sessions are never rewritten.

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
| [Demo guide](docs/DEMO_GUIDE.md) | A 2–3 minute walkthrough for judges, plus a detailed tour |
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
