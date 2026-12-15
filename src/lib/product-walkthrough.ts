import type { TourStep } from './product-tours';

export type WalkStep = TourStep & { section: string; route: string; mode?: 'demo' | 'personal'; optional?: boolean };
const step = (section: string, route: string, id: string, selector: string, title: string, text: string, options: Partial<WalkStep> = {}): WalkStep =>
  ({ section, route, id, selector, title, text, ...options });

// A continuous path through existing screens. Optional controls are omitted when a workspace has no matching data.
export const walkthrough: WalkStep[] = [
  step('Welcome', '/demo', 'welcome', '.page-head h1', 'Welcome to Studyspace', 'Explore materials, practise, understand progress and shape a plan that fits you.'),
  step('Home', '/demo', 'recommendation', '.study-spotlight h2', 'A useful next step', 'This topic is recommended from your plan and available evidence.', { optional: true }),
  step('Home', '/demo', 'reason', '.spotlight-copy > p', 'See why', 'The reason explains why this session matters now.', { optional: true }),
  step('Home', '/demo', 'continue', '.spotlight-actions a', 'Continue studying', 'Open your next session if you wish; Next keeps the walkthrough moving.', { optional: true }),
  step('Home', '/demo', 'tasks', '.tasks-section .task > summary, .tasks-section h2', 'Inspect a task', 'Open a task to see its reason and study options.', { advance: true }),
  step('Home', '/demo', 'progress', '.daily h2', 'Progress at your pace', 'Daily progress tracks completed tasks, not academic mastery.'),
  step('Subjects', '/subjects', 'nav-subjects', '[data-tour-nav="Subjects"]', 'Open Subjects', 'Choose Subjects to organise topics, exams and materials.', { advance: true }),
  step('Subjects', '/subjects', 'select', '.subject-select', 'Choose a subject', 'Select the subject you want to explore.', { optional: true, advance: true }),
  step('Subjects', '/subjects', 'materials', '[aria-label="Subject view"] :is(button,a)', 'Open Materials', 'Select Materials to inspect the sources for this subject.', { match: '^Materials$', advance: true, optional: true }),
  step('Materials', '/subjects', 'sample', '.files button', 'Inspect a sample source', 'This demo shows authored sample text; it does not analyse uploaded files.', { match: '^View sample$', advance: true, optional: true, mode: 'demo' }),
  step('Materials', '/subjects', 'browse', '.materials-drop button', 'Bring your material', 'Browse for a digital-text PDF or paste your notes.', { match: '^Browse files$', optional: true, mode: 'personal' }),
  step('Materials', '/subjects', 'review', 'button', 'Review topic suggestions', 'Check suggested topics before adding them to your map.', { match: '^Review sample topics$', advance: true, optional: true, mode: 'demo' }),
  step('Materials', '/subjects', 'source', '.topic-review article details summary', 'Check the source', 'Compare each suggestion with its cited passage.', { advance: true, optional: true }),
  step('Study', '/study', 'nav-study', '[data-tour-nav="Study"]', 'Open Study', 'Choose Study to practise in a planned or independent session.', { advance: true }),
  step('Study', '/study', 'subject', '.subject-tab', 'Pick a subject', 'Choose a subject that you want to practise.', { optional: true, advance: true }),
  step('Study', '/study', 'guided', '[aria-label="Study mode"] :is(button,a)', 'Follow your plan', 'Guided Study follows a planned session.', { match: '^Guided study$', optional: true, advance: true }),
  step('Study', '/study', 'free', '[aria-label="Study mode"] :is(button,a)', 'Choose your own topic', 'Free Study lets you choose where to focus.', { match: '^Free study$', optional: true, advance: true }),
  step('Study', '/study', 'topic', '.topic-row', 'Choose a topic', 'Select a topic to open its learning activities.', { optional: true, advance: true }),
  step('Study', '/study', 'notes', '.activity-button', 'Read the notes', 'Check explanations against their sources.', { match: '^Notes', optional: true, advance: true }),
  step('Study', '/study', 'citations', '.notes-cite a, .notes-source-list summary', 'Follow a citation', 'Open a source reference to inspect its origin.', { optional: true, advance: true }),
  step('Study', '/study', 'flashcards', '.activity-button', 'Try flashcards', 'Recall an answer before you reveal it.', { match: '^Flashcards', optional: true, advance: true }),
  step('Study', '/study', 'reveal', '.flashcard', 'Reveal the answer', 'Click the real card to see its answer.', { optional: true, advance: true }),
  step('Study', '/study', 'rating', '[aria-label="Rate this card"] button', 'Rate your recall', 'Ratings schedule review; they do not determine mastery.', { optional: true }),
  step('Study', '/study', 'quiz', '.activity-button', 'Try a quiz', 'Marked answers can inform estimated mastery.', { match: '^Quiz', optional: true, advance: true }),
  step('Study', '/study', 'feedback', '.quiz-feedback, .quiz-result-metrics', 'Use feedback', 'Review mistakes to decide what to practise next.', { optional: true }),
  step('Knowledge map', '/subjects', 'nav-map', '[data-tour-nav="Subjects"]', 'Open the knowledge map', 'Return to Subjects to see topic connections.', { advance: true }),
  step('Knowledge map', '/subjects', 'map-tab', '[aria-label="Subject view"] :is(button,a)', 'Select Knowledge Map', 'Open the map for this subject.', { match: '^Knowledge Map$', optional: true, advance: true }),
  step('Knowledge map', '/subjects', 'node', '.react-flow__node, .map-list button', 'Explore a topic', 'Select a node to inspect evidence and relationships.', { optional: true, advance: true }),
  step('Knowledge map', '/subjects', 'edges', '.graph-legend', 'Read the connections', 'Arrows mark prerequisites; dashed lines mark related topics.', { optional: true }),
  step('Knowledge map', '/subjects', 'mastery', '.graph-inspector .mastery-badge, .mastery-panel .topic-metrics', 'Mastery is estimated', 'Eligible marked answers inform this estimate; unassessed does not mean zero.', { optional: true }),
  step('Calendar', '/calendar', 'nav-calendar', '[data-tour-nav="Calendar"]', 'Open Calendar', 'See sessions beside your available study time.', { advance: true }),
  step('Calendar', '/calendar', 'session', '.task > summary', 'Inspect a session', 'Open a scheduled session to see its reason.', { optional: true, advance: true }),
  step('Calendar', '/calendar', 'move', '.task[open] .task-detail button', 'Explore moving a task', 'Open the date picker; close it without changing the plan.', { match: '^Move task$', optional: true, advance: true }),
  step('Calendar', '/calendar', 'date', 'dialog input[name="date"]', 'Choose a workable day', 'Capacity checks help keep the plan realistic; saving is your choice.', { optional: true }),
  step('Calendar', '/calendar', 'capacity', '.dashboard > aside > p', 'Respect your available time', 'Your routine sets daily capacity and rest days.', { optional: true }),
  step('Profile', '/profile', 'nav-profile', '[data-tour-nav="Profile"]', 'Open Profile', 'See activity and adjust your study preferences.', { advance: true }),
  step('Profile', '/profile', 'heatmap', '#study-activity-heading', 'See your activity', 'The heatmap records completed activities.'),
  step('Profile', '/profile', 'xp', '.progress-summary h2', 'Celebrate effort', 'XP and levels reward activity; mastery uses marked evidence.', { optional: true }),
  step('Profile', '/profile', 'streak', '.progress-summary small', 'Rest is allowed', 'A streak is optional motivation, not a requirement.', { match: '^Current streak', optional: true }),
  step('Profile', '/profile', 'preferences', '[aria-label="Edit study routine"], .settings-summary h2', 'Make the plan yours', 'Adjust study minutes and rest days whenever your circumstances change.', { optional: true }),
  step('Finish', '/demo', 'finish', '[data-tour-nav="Home"]', 'You are ready', 'Return Home. Restart this walkthrough any time from Help.', { advance: true }),
];

export const walkSections = [...new Set(walkthrough.map(item => item.section))];
