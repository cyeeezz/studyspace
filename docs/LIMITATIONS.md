# Known limitations and future improvements

Studyspace is a hackathon MVP. This page lists what it does not yet do, honestly and in one place. Detailed notes live in each subsystem's documentation.

## Genuine release blockers

None in the application code. Before a public release:

- Earlier Preview registration with custom SMTP was developer-reported. Current registration and recovery email delivery remain unconfirmed after a Brevo sending restriction and account review. See [deployment status](DEPLOYMENT.md). The public demo needs no account.

## Accepted MVP limitations

- **AI content can be wrong.** Generated notes, flashcards, questions and topic suggestions are grounded in the student's sources but are not independently fact-checked. Students should review them. Formulas render as text, not typeset mathematics.
- **AI-assisted marks are a guide.** They are not an official mark scheme or examination grade. Results that do not match the rubric are set aside and stay pending.
- **Estimated mastery is an estimate.** It uses only the student's own marked answers, weighted by recency, difficulty and marking type. It does not predict exam results, and topics need several questions before evidence confidence rises.
- **Materials.** Digital PDFs and UTF-8 text only, with these limits:
  - files of up to 3 MiB, 40 pages and 120,000 extracted characters;
  - five files per selection and 30 documents per subject.

  Scanned PDFs need a digital copy or pasted text, and complex visual or mathematical layout can lose fidelity.
- **Topic analysis** reads up to three documents (18 passages, 14,000 characters) per request. Larger material must be analysed in sections.
- **Usage allowances.** Daily, cooldown and concurrency limits apply to analysis, generation and marking. There are no automatic retries.
- **Planning.**
  - The plan covers seven days.
  - Each session assigns at most two activities, so the full notes → flashcards → quiz cycle spans sessions or Free Study.
  - Sessions are placed on days, not hourly time slots, and there is no external calendar sync.
- **Gamification.**
  - Historical rest days use the **current** study routine.
  - Deleting a subject removes the XP and achievements derived from its activity history.
  - Profile reads the retained activity history to calculate lifetime statistics.
- **No question editing** for generated assessments; regenerate instead.

## Demo-specific limitations

- The demo runs on a **fixed sample date**, Thursday 10 December 2026, so its exam dates, sample history and plan stay coherent on any real date.

  A relative date was considered. The demo's starting state is computed when pages are pre-rendered at build time, so a real-date anchor would make the server and browser renders disagree. It would also mean re-anchoring the sample history and heatmap, which was too broad a change for the final checkpoint.
- Sample notes, flashcards, questions and topic-analysis suggestions are authored, not generated. Materials are previewed, not uploaded.
- Written answers are self-assessed with labelled simulated feedback and **do not count towards mastery**. Only automatically marked parts update the demo's estimates.
- Earlier quiz history, streaks and earlier XP are labelled sample values. Mastery and the plan are recalculated by the real engines.
- Demo progress is stored in one browser only.

## Known technical trade-offs

- Mastery, plans and gamification are recalculated from stored evidence on read rather than cached. This is simple and consistent, but each Profile or Home load does more work as history grows.
- Hosted migrations were applied in the SQL Editor, so the Supabase CLI migration history may need recording before CLI-based deploys.
- Browser tests for personal accounts need a disposable PostgreSQL and PostgREST fixture. Hosted checks are run manually by the owner.

## Future optional improvements

The current MVP does not include friend challenges or leaderboards, external calendar synchronisation, a voice study companion, or music-service controls. See the [proposed learner roadmap](submission/BUSINESS_PLAN.md#proposed-learner-roadmap) for the privacy, consent and provider feasibility checks each would need.

- Custom SMTP and a production email domain.
- Typeset mathematics in notes and questions.
- Question editing and richer question variety.
- Spaced-repetition scheduling for individual flashcards.
- Hourly timetable slots and calendar export.
- Optical character recognition for scanned PDFs.
- Cached progress summaries for long histories.
- A relative demo date with build-independent rendering.
