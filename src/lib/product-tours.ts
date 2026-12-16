// Presentation-only guidance. Selectors identify existing controls; nothing here invokes them.
export type TourStep = { id: string; selector: string; match?: string; title: string; text: string; demo?: string; advance?: boolean };
export type FeatureTour = { id: string; name: string; family: string; route: string; steps: TourStep[] };
const s = (id: string, selector: string, title: string, text: string, extra: Partial<TourStep> = {}): TourStep => ({ id, selector, title, text, ...extra });
const control = (id: string, match: string, title: string, text: string, advance = false): TourStep => s(id, 'button, a, summary', title, text, { match, advance });
const routine = [
  s('minutes', '[aria-label="daily duration"], .routine-group', 'Make time realistic', 'Choose the study minutes that fit your day.'),
  s('days', '.routine-days', 'Rest belongs in the plan', 'Unselected days have no study availability.'),
  s('session', '[aria-label="session duration"]', 'Choose your session length', 'Shorter sessions can make room for a busy day.'),
];
export const featureTours: FeatureTour[] = [
  { id: 'setup-1', name: 'Setup · About you', family: 'Setup', route: '/onboarding', steps: [
    s('welcome', '#setup-title', 'A workspace for your pace', 'Set up a revision plan around your subjects and available time.'),
    s('name', 'input[name="display_name"]', 'Make it yours', 'Choose the name you want to see in your workspace.'),
    control('zone', '^Change time zone$', 'Check your time zone', 'Your time zone keeps study dates aligned with your day.', true),
    control('continue', '^Continue$', 'Continue when ready', 'Use the form to save your details; skipping guidance does not skip setup.'),
  ] },
  { id: 'setup-2', name: 'Setup · Routine', family: 'Setup', route: '/onboarding', steps: routine },
  { id: 'setup-3', name: 'Setup · Subject', family: 'Setup', route: '/onboarding', steps: [
    s('name', 'input[name="name"]', 'Start with one subject', 'Enter a subject name; save it when you are ready.'),
    s('colour', '.setup-colours', 'Give it a colour', 'Use a colour to recognise this subject across your workspace.'),
    control('materials', '^Import your notes$', 'Bring your source material', 'Open this optional section to upload a digital PDF or paste notes.', true),
    control('exam', '^Add an upcoming exam$', 'Add an exam if useful', 'An exam date helps the planner prioritise revision.', true),
    s('date', 'input[type="date"]', 'Check the date', 'Use the actual examination date; this field is optional.'),
    control('continue', '^(Continue|Skip for now)$', 'Keep moving at your pace', 'You can add materials, topics and exams later in Subjects.'),
  ] },
  { id: 'setup-4', name: 'Setup · Ready', family: 'Setup', route: '/onboarding', steps: [
    s('review', '.setup-review dt', 'Check what you saved', 'Review your routine and subjects before entering the workspace.'),
    s('optional', '.setup-next', 'Diagnosis is optional', 'A diagnostic can provide starting evidence; you can also begin without one.'),
    control('finish', '^(Enter Studyspace|Return to workspace)$', 'Your workspace is ready', 'Finish setup yourself; Home guidance will help you find your next step.'),
  ] },
  { id: 'home', name: 'Home', family: 'Home', route: '/demo', steps: [
    s('recommended', '.study-spotlight h2', 'Your next useful session', 'This recommendation uses the plan and available learning evidence.'),
    s('reason', '.spotlight-copy > p', 'Understand the suggestion', 'Read why this topic is worth revisiting now.'),
    control('continue', '^Continue studying$', 'Start your next session', 'Continue with your recommended topic.', true),
    s('tasks', '.tasks-section h2', 'See today’s tasks', 'Open a task to inspect its reason and study options.'),
    s('progress', '.daily [role="progressbar"]', 'Progress without judgement', 'This tracks scheduled tasks completed today, not academic mastery.'),
    s('calendar', '.mini-grid button[aria-pressed="true"]', 'Look ahead', 'Check how study sessions and exams fit into your week.'),
    s('empty', '.tasks-section .state', 'Start where you are', 'Follow the suggested next step, or use Free study when no session is planned.'),
  ] },
  { id: 'subjects', name: 'Subjects', family: 'Subjects & Materials', route: '/subjects', steps: [
    control('add', '^Add subject$', 'Build your workspace', 'Add a subject when you are ready; the tour never saves one for you.', true),
    s('select', '.subject-select', 'Choose a subject', 'Select the subject whose topics or materials you want to explore.', { advance: true }),
    control('materials', '^Materials$', 'Open your materials', 'Keep source documents together for this subject.', true),
    control('map', '^Knowledge Map$', 'See how topics connect', 'Open the map to inspect topic relationships and estimated mastery.', true),
    s('topic', '.topic-grid a', 'Choose what to study', 'Open a topic’s notes or practice activity.', { advance: true }),
  ] },
  { id: 'subject-form', name: 'Subjects · Add', family: 'Subjects & Materials', route: '/subjects', steps: [
    s('name', 'input[name="name"]', 'Name your subject', 'Use a name you will recognise in your plan.'),
    s('date', 'input[type="date"]', 'Exam dates are optional', 'Add an exam date if you have one.'),
    control('save', '^Save subject$', 'Save when ready', 'Only pressing Save subject creates or updates the subject.'),
  ] },
  { id: 'materials-entry', name: 'Materials', family: 'Subjects & Materials', route: '/subjects', steps: [
    control('open', '^Materials$', 'Open Materials', 'Select this tab for source documents and topic analysis guidance.', true),
    control('empty', '^Add subject$', 'Create a subject first', 'Materials belong to a subject; add one when you are ready.', true),
  ] },
  { id: 'map-entry', name: 'Knowledge map', family: 'Knowledge map', route: '/subjects', steps: [
    control('open', '^Knowledge Map$', 'Open the knowledge map', 'Select this tab to explore topics, connections and learning evidence.', true),
    control('empty', '^Add subject$', 'Start with a subject', 'Create a subject before organising its topics.', true),
  ] },
  { id: 'materials', name: 'Materials', family: 'Subjects & Materials', route: '/subjects', steps: [
    s('browse', 'button, .upload', 'Bring readable materials', 'Browse for a digital-text PDF or text file.', { match: 'Browse files|Select a PDF', demo: 'Demo selection remembers filenames only; files are not read or uploaded.' }),
    control('paste', '^Paste text$', 'Use notes you already have', 'Paste text instead of uploading a file; saving is your choice.', true),
    control('sample', '^View sample$', 'Inspect the sample source', 'This opens authored sample text, not live document processing.', true),
    control('analyse', '^Analyse materials$', 'Explore topic analysis', 'Open analysis options; AI runs only when you request it.', true),
    control('request', '^(Analyse selected materials|Analyse my notes|Analyse again)$', 'Ask for topic suggestions', 'This sends selected source text to external AI; check its suggestions before confirming.'),
    control('review', '^(Review sample topics|Show review)$', 'Review before adding', 'Open suggestions and check them against the source.', true),
  ] },
  { id: 'paste', name: 'Materials · Paste', family: 'Subjects & Materials', route: '/subjects', steps: [
    s('title', 'input', 'Name this material', 'Give your notes a title you can recognise later.'),
    s('text', 'textarea', 'Paste the source text', 'Use readable text you have permission to use.'),
    control('save', '^Save and prepare text$', 'Prepare when ready', 'Saving stores the material; it does not automatically request AI analysis.'),
  ] },
  { id: 'analysis', name: 'Materials · Analysis', family: 'Subjects & Materials', route: '/subjects', steps: [
    s('select', '.review-selection label', 'Choose the relevant source', 'Select ready materials that cover the topics you want to study.'),
    control('request', '^(Analyse selected materials|Analyse my notes|Analyse again)$', 'Request suggestions yourself', 'Selected text goes to external AI only when you request analysis.'),
    control('review', '^Show review$', 'Inspect the suggestions', 'Open a saved review, check citations and edit before confirming.', true),
  ] },
  { id: 'review', name: 'Materials · Review', family: 'Subjects & Materials', route: '/subjects', steps: [
    s('choose', '.topic-review .review-check', 'Choose useful suggestions', 'Select the topics you want to keep; suggestions can be wrong.'),
    s('sources', '.topic-review article details summary', 'Check the source', 'Expand the reference and compare it with the proposed topic.', { advance: true }),
    control('edit', '^Edit suggestion or merge$', 'Make suggestions your own', 'Edit a title or merge a suggestion before saving it.', true),
    control('confirm', '^Confirm [0-9]+ topics?$', 'You decide what is added', 'Confirm only the suggestions you have reviewed.'),
  ] },
  { id: 'study', name: 'Study', family: 'Study', route: '/study', steps: [
    s('subject', '.subject-tab', 'Pick a subject', 'Choose the subject you want to practise.'),
    control('guided', '^Guided study$', 'Follow your plan', 'Guided study follows a scheduled session.', true),
    control('free', '^Free study$', 'Choose your own direction', 'Free study lets you choose a topic and activity.', true),
    s('topic', '.topic-row', 'Choose a topic', 'Open a topic to explore its available resources.', { advance: true }),
    s('notes', '.activity-button', 'Start with notes', 'Use the activity controls to switch between notes, flashcards and quizzes.', { match: '^Notes', advance: true }),
    s('cards', '.activity-button', 'Recall with flashcards', 'Try recalling an answer before revealing it.', { match: '^Flashcards', advance: true }),
    s('quiz', '.activity-button', 'Check your understanding', 'A quiz can provide evidence for estimated mastery.', { match: '^Quiz', advance: true }),
  ] },
  { id: 'notes', name: 'Study · Notes', family: 'Study', route: '/study', steps: [
    s('body', '.notes-body > h3, .notes-markdown > h2, .notes-markdown > p', 'Read with curiosity', 'Check generated explanations against your source materials.', { demo: 'These are authored sample notes for the demo.' }),
    s('citations', '.notes-source-list summary, .notes-cite a', 'Follow the evidence', 'Open a citation to inspect the original source.', { advance: true }),
    control('reviewed', '^Mark as reviewed$', 'Record your review', 'Reviewing notes records activity; it does not prove mastery.'),
  ] },
  { id: 'flashcards', name: 'Study · Flashcards', family: 'Study', route: '/study', steps: [
    s('reveal', '.flashcard', 'Recall before revealing', 'Think of your answer, then reveal the card when ready.', { advance: true }),
    control('rating', '^Again$', 'Rate your recall honestly', 'Again, Hard, Good and Easy guide review timing, not academic mastery.'),
    s('card', '.flashcard', 'Practise at your pace', 'You can leave this activity and return later.'),
  ] },
  { id: 'quiz', name: 'Study · Quiz', family: 'Study', route: '/study', steps: [
    s('answer', '.answers, .quiz-number, .activity-content textarea', 'Try an answer', 'Answer in your own time; tutorial controls never submit your work.'),
    control('check', '^Check answer$', 'Check when ready', 'This checks your response; mistakes help identify what to revisit.'),
    control('next', '^Next question$', 'Move at your pace', 'Continue when you are ready to try another question.'),
  ] },
  { id: 'feedback', name: 'Study · Feedback', family: 'Study', route: '/study', steps: [
    s('result', '.quiz-result-metrics, .quiz-feedback', 'Mistakes are guidance', 'Review explanations to decide what to practise next.'),
    s('written', '.written-feedback, .quiz-feedback fieldset', 'Read marks thoughtfully', 'AI-assisted written marks can be inconsistent; review the feedback and criteria.', { demo: 'Written marks here are self-assessed; they do not contribute to mastery.' }),
    control('mark', '^(Mark written answers|Retry marking)$', 'Request written feedback', 'This explicitly requests AI marking; the tour will never press it.'),
    s('criteria', '.written-feedback summary', 'Check the criteria', 'Generated criteria are not an official examination mark scheme.', { advance: true }),
  ] },
  { id: 'map', name: 'Knowledge map', family: 'Knowledge map', route: '/subjects', steps: [
    s('node', '.react-flow__node, .map-list button', 'Explore a topic', 'Select a topic to inspect its learning evidence and resources.', { advance: true }),
    s('edges', '.graph-legend', 'Understand connections', 'Solid arrows show prerequisites; dashed lines show related topics.'),
    s('mastery', '.graph-inspector .mastery-badge, .graph-inspector .topic-metrics', 'Mastery is an estimate', 'Eligible marked answers inform this estimate, not activity or AI guesses.'),
    s('unassessed', '.mastery-unassessed', 'Unassessed is not zero', 'No eligible evidence means we do not yet know, not that you know nothing.'),
    s('confidence', '.mastery-panel .topic-metrics', 'Consider the evidence', 'Confidence describes the available evidence; it is not a guarantee of readiness.'),
    control('list', '^List$', 'Use the accessible list', 'The list offers another way to select topics.', true),
  ] },
  { id: 'calendar', name: 'Calendar', family: 'Calendar', route: '/calendar', steps: [
    s('view', '[aria-label="Calendar view"]', 'Choose your view', 'Switch between a weekly and monthly view.'),
    s('day', '.calendar-grid button', 'Look at a day', 'Select a date to see its sessions and exams.', { advance: true }),
    s('session', '.task > summary', 'Inspect a session', 'Open the session to see its reason and available controls.', { advance: true }),
    s('capacity', '.dashboard > aside > p', 'Respect your capacity', 'Available minutes come from your routine; rest days have no study time.'),
    s('warning', '.plan-notes, .state-error', 'Read scheduling warnings', 'Warnings explain when the plan cannot fit all the work.'),
  ] },
  { id: 'session', name: 'Calendar · Session', family: 'Calendar', route: '/calendar', steps: [
    s('reason', '.task[open] .task-detail > p', 'Understand this session', 'The reason explains why this work was scheduled.'),
    control('move', '^Move task$', 'Adjust the plan', 'Open the date picker to consider another day; nothing moves until you save.', true),
    control('study', '^Open study$', 'Study when ready', 'Open the session to work through its activities.', true),
  ] },
  { id: 'move', name: 'Calendar · Move', family: 'Calendar', route: '/calendar', steps: [
    s('date', 'input[name="date"]', 'Choose a workable day', 'Capacity checks help you keep the plan realistic.'),
    control('save', '^Save new date$', 'Keep control of changes', 'Save only when ready; close this dialog to leave the plan unchanged.'),
  ] },
  { id: 'profile', name: 'Profile', family: 'Profile', route: '/profile', steps: [
    s('activity', '#study-activity-heading', 'See your study activity', 'The heatmap records activity, not academic achievement.'),
    s('xp', '.progress-summary [role="progressbar"]', 'Celebrate participation', 'XP and levels reward activity; they are separate from mastery.'),
    s('streak', '.progress-summary small', 'Rest is allowed', 'Streaks are optional motivation; you do not need to study every day.', { match: '^Current streak' }),
    s('mastery', 'h2', 'Keep evidence separate', 'Estimated mastery uses eligible marked evidence, not XP.', { match: '^Estimated mastery$' }),
    s('routine', '[aria-label="Edit study routine"]', 'Change your routine', 'Adjust available minutes, rest days and session length whenever needed.', { advance: true }),
  ] },
  { id: 'routine', name: 'Profile · Routine', family: 'Profile', route: '/profile', steps: routine },
];

export type WalkthroughState = { status: 'active' | 'complete' | 'skipped'; index: number; version?: number };
export type TourPreferences = { all?: boolean; walkthrough?: WalkthroughState; tours: Record<string, { status: 'active' | 'complete' | 'skipped'; step: string }> };
export const tourKey = (scope: string) => `studyspace:tour:v2:${scope}`;
export function readTourPreferences(raw: string | null): TourPreferences {
  try {
    const value = JSON.parse(raw ?? '{}');
    if (!value || typeof value !== 'object') return { tours: {} };
    const tours: TourPreferences['tours'] = {};
    for (const tour of featureTours) {
      const saved = value.tours?.[tour.id];
      if (saved && ['active', 'complete', 'skipped'].includes(saved.status) && typeof saved.step === 'string') tours[tour.id] = saved;
    }
    const walk = value.walkthrough;
    const walkthrough = walk && ['active', 'complete', 'skipped'].includes(walk.status) && Number.isInteger(walk.index) && walk.index >= 0
      ? { status: walk.status as WalkthroughState['status'], index: walk.version === 2 ? walk.index : 0, version: 2 } : undefined;
    return { all: value.all === true, walkthrough, tours };
  } catch { return { tours: {} }; }
}
