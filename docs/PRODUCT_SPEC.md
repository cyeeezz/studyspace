# Product specification

A student can turn revision material from multiple subjects into a schedule, study against that schedule, and see assessment results change which topics come up next. The sample walkthrough should make the change visible through a task reason and a before/after priority or schedule comparison.

## Workspace and onboarding

Offer account creation and a clearly marked demo with seeded data and independent browser-local state. Explain that demo changes stay in that browser and can be reset. Use Supabase persistence for signed-in users. Support resuming onboarding after refresh. Collect timezone, weekday study limits, weekly limit and preferred session length. Create the first subject, optionally add multiple exams and upload digital-text PDFs or paste text. Show analysis status and allow the student to edit, accept or discard topic proposals and relationships. Offer a skippable diagnostic, then a plan preview with time totals, reasons and conflicts before confirmation. A student may finish with an empty plan or proceed with manually added topics, including when skipping upload, exams or assessment.

## Primary navigation

| Page | Student actions and feedback |
| --- | --- |
| Home | See today’s tasks, completed task percentage, scheduled minutes still pending, current streak, exams and reminders. Use a subject-coloured mini calendar, expand task reasons and pick up the current or next task. Show a distinct empty state when nothing is scheduled. |
| Study | Open guided study from a task or choose a subject and topic in free study. Switch among objectives, compiled notes, flashcards and multiple-choice quizzes. Reveal a card before rating Again, Hard, Good or Easy. See quiz results, per-topic performance, explanations and available source links after submission. Track session completion and offer optional diagnostic mode. |
| Subjects | Create, edit and delete subjects, choose colours, manage several exam dates and documents, and see assessed-topic coverage and estimated mastery. Topics includes editable names, summaries, subtopics and topic-level study actions. Knowledge Map supports selecting nodes, inspecting and editing relationships, and a keyboard-accessible list. Materials shows document status, source navigation, upload and deletion. Study launches subject-wide learning activities. |
| Calendar | Toggle week and month views, filter by subjects, select a day for details, view exams and pending, overdue and completed sessions. Move sessions through a date picker with capacity checks, and open future tasks early after confirming capacity. |
| Profile | Display heatmap, current and longest streak, XP, quiz and flashcard counts, logged study duration and estimated mastery history. Edit study preferences and timezone and manage account details and sign-out. |

## Study and progress contracts

Task completion measures completion of scheduled work. Today’s percentage is completed scheduled tasks divided by all scheduled tasks for the day. Zero tasks shows “No tasks scheduled.” Remaining time sums pending planned minutes. Mastery measures assessment evidence, with “Not assessed” until evidence exists. Show the number of assessed topics alongside subject averages. Priority estimates scheduling need and has its own label and reason. XP rewards recorded actions. Flashcard confidence primarily determines due dates.

Study events persist across reloads. Quizzes and diagnostics share server-scored multiple-choice questions; diagnostics may be skipped without creating mastery evidence. Notes, questions, explanations and flashcards carry an AI-generated label and can be edited. A question can only cite verified stored chunks; if no verified citation exists, say so. Manual topics and resources are usable without an AI key. For deleted materials, explain source unavailability on retained resources.

Exam reminders initially appear in the app. Use date-only exams and study sessions by default. Session completion is an explicit action. See architecture for timing, cap and award rules.

## Out of scope

Music, complex achievements and leaderboards, a recovery dashboard, advanced written-answer marking, OCR and handwriting, embeddings, drag-and-drop calendar, offline/PWA and push notifications.

## Identity and prototype

Studyspace is the neutral working wordmark for an independent student workspace. Use UK English and show a clear demo indicator. Keep infrastructure, provider details and promotional content out of the student interface. During Milestone 1 all data and interactions are explicitly local samples.
