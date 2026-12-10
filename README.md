# Studyspace

Studyspace is a study workspace prototype for organising subjects, exploring how topics connect, and practising with notes, flashcards and quizzes. Milestone 1 is complete. The accepted frontend runs as a self-contained browser-local demo with sample content.

## What you can try

The five main pages share the coral navigation and support light and dark appearance. Sample resources span Biology, Mathematics, Physics, Computer Science and Psychology. New subjects without resources show an empty state.

- **Home and Calendar** show scheduled study tasks and exams, with guided study links and a sample rescheduling flow.
- **Study** supports guided sessions and free study. Review notes, rate flashcards, submit a quiz and finish assigned activities.
- **Subjects** includes an editable knowledge map with relationship filters, an inspector, drag, pan, zoom and an expanded view.
- **Quizzes** support multiple choice, multiple select, true/false, fill in the blank, short answer, long answer, structured multipart and numerical questions. Free study lets you choose topics, difficulty, formats and Practice or Exam mode. Written answers use model answers and self-assessed rubrics.
- **Profile** shows sample progress and a Monday-first activity heatmap with 3-month, 6-month and 1-year ranges.

## Run the project

Install Node.js 22.13 or later, then open a terminal in the project folder. Run these commands:

```sh
npm ci
npm run dev
```

Open http://localhost:3000. The demo needs no environment variables. In Codex Cloud, use the authenticated preview link for your workspace. Use `npm run build` followed by `npm start` to run the production build locally.

Built with Next.js App Router, React, strict TypeScript, Tailwind CSS, Lucide, React Flow and Recharts. The package lockfile pins dependencies. The Next.js and PostCSS files contain the build configuration.

## Verify changes

```sh
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

In Codex Cloud, when system Chromium is available, run `PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium npm run test:e2e` instead of installing a browser. Playwright uses port 3000 and can reuse a running Studyspace server.

## Demo data and next milestones

Progress, subject edits, graph positions, settings and quiz drafts are stored in this browser’s local storage. They survive a refresh in the same browser and origin. **Profile → Reset demo changes** restores the sample data. The demo uses a fixed study date and a finite question bank. Exam answer keys ship in the browser bundle, and written marks are self-assessed. Sample document selections do not process files. Scheduling and historical mastery examples are illustrative.

Milestone 2 is the next stage and covers authentication and private subject storage. Document processing, secure assessment delivery and adaptive scheduling are later milestones. See the [development plan](docs/DEVELOPMENT_PLAN.md), [architecture](docs/ARCHITECTURE.md) and [database schema](docs/DATABASE_SCHEMA.md). The environment template contains empty placeholders for later integrations.
