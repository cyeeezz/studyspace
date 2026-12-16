import type { TourStep } from './product-tours';

export type TourView = 'topics' | 'materials' | 'source' | 'map' | 'inspector' | 'guided' | 'cards' | 'revealed' | 'free' | 'session';
export type WalkStep = TourStep & {
  chapter: number;
  route: string;
  view?: TourView;
  primary?: string;
  direct?: Pick<TourStep, 'selector' | 'match'>;
  fallback?: string;
};

export const chapters = ['Home', 'Subjects & Materials', 'Topics & Knowledge Map', 'Study', 'Mastery & Feedback', 'Calendar', 'Profile'];
export const subjectTabs = '[aria-label="Subject view"] :is(button,a)';
export const studyModes = '[aria-label="Study mode"] :is(button,a)';
export const mapNodes = '.react-flow__node, .map-list button';
export const sampleButton = { selector: '.files button', match: '^View sample$' };
export const sessionButton = { selector: '.task > summary' };
export const subjectTab = (label: string) => ({ selector: subjectTabs, match: '^' + label + '$' });
export const studyMode = (label: string) => ({ selector: studyModes, match: '^' + label + '$' });
export const nav = (label: string) => ({ selector: '[data-tour-nav="' + label + '"]' });

export const walkthrough: WalkStep[] = [
  { id: 'welcome', chapter: 1, route: '/demo', selector: '', title: 'Take the Essential Tour',
    text: 'See how Studyspace turns your materials into practice and a plan that fits your time. Allow about a minute.' },
  { id: 'home', chapter: 1, route: '/demo', selector: '.study-spotlight h2',
    title: 'Find a useful next step', text: 'Home shows your recommended session and why it comes next.',
    fallback: 'Home shows your next session once you have a study plan.', primary: 'Open Subjects', direct: nav('Subjects') },
  { id: 'subject', chapter: 2, route: '/subjects', view: 'topics', selector: subjectTabs, match: '^Materials$',
    title: 'Keep subjects and sources together', text: 'Each subject has a Materials tab for the sources you study from.',
    fallback: 'Add your first subject here to make its Materials tab available.', primary: 'Open Materials', direct: subjectTab('Materials') },
  { id: 'materials', chapter: 2, route: '/subjects', view: 'materials', selector: '.materials-drop-copy, .files button',
    title: 'Start with your own material', text: 'Add a digital-text PDF or paste notes. You decide when to analyse them.',
    demo: 'Explore authored sample text. The public demo does not upload or analyse your files.',
    fallback: 'Materials will appear here after you add a subject.', direct: sampleButton },
  { id: 'source', chapter: 3, route: '/subjects', view: 'source', selector: '.material-preview strong, .analysis-controls h3, .analysis-toggle',
    title: 'Check where a suggestion came from', text: 'Review topic suggestions against cited passages before adding anything to your map.',
    demo: 'This is sample source text. Sample suggestions show how to check a topic against its cited passage.',
    fallback: 'When source text is available, use citations to check suggestions before you confirm them.',
    primary: 'Open Topics', direct: { selector: 'dialog:has(.material-preview) [aria-label="Close dialog"]' } },
  { id: 'topics', chapter: 3, route: '/subjects', view: 'topics', selector: subjectTabs, match: '^Knowledge Map$',
    title: 'See how your topics connect', text: 'Topics organise what to revise. The Knowledge Map shows how concepts relate.',
    fallback: 'Add a subject and topics to build your Knowledge Map.', primary: 'View Knowledge Map', direct: subjectTab('Knowledge Map') },
  { id: 'map', chapter: 3, route: '/subjects', view: 'map', selector: mapNodes,
    title: 'Inspect a topic', text: 'Select a topic to see its relationships, sources where available and estimated mastery.',
    fallback: 'Your map will show relationships once you have topics to connect.',
    primary: 'Open Guided Study', direct: nav('Study') },
  { id: 'guided', chapter: 4, route: '/study', view: 'guided', selector: '.session-heading h2',
    title: 'Follow a planned session', text: 'Guided Study follows a session from your plan. Try recalling a flashcard answer.',
    fallback: 'Guided Study follows planned sessions when available. Add topics to get started.', primary: 'Open flashcards' },
  { id: 'card', chapter: 4, route: '/study', view: 'cards', selector: '.flashcard',
    title: 'Recall before revealing', text: 'Think of your answer, then reveal the card when you’re ready.',
    fallback: 'Flashcards appear when a deck is available for this topic.', primary: 'Reveal answer', direct: { selector: '.flashcard' } },
  { id: 'answer', chapter: 4, route: '/study', view: 'revealed', selector: '.flashcard[aria-pressed="true"]',
    title: 'Choose your own pace', text: 'You can leave a card unrated. Free Study lets you choose what to practise.',
    fallback: 'Free Study lets you pick a topic and practise whenever you like.', primary: 'Open Free Study', direct: studyMode('Free study') },
  { id: 'free', chapter: 4, route: '/study', view: 'free', selector: '[aria-label="Study resources"] .activity-button',
    title: 'Pick an activity', text: 'Read notes, practise recall with flashcards or check your understanding with a quiz.',
    fallback: 'Choose a topic to see its notes, flashcards and quizzes as they become available.', primary: 'View mastery' },
  { id: 'mastery', chapter: 5, route: '/subjects', view: 'inspector', selector: '.topic-metrics dt, .graph-inspector .mastery-unassessed',
    title: 'Use mastery as a guide', text: 'Marked answers inform this estimate. Unassessed means evidence is missing. Quiz feedback suggests what to revisit.',
    fallback: 'When you have marked answers, Studyspace can estimate mastery. Use quiz feedback to decide what to revisit.',
    primary: 'Open Calendar', direct: nav('Calendar') },
  { id: 'calendar', chapter: 6, route: '/calendar', selector: sessionButton.selector,
    title: 'Make time for study and rest', text: 'The plan adapts to learning evidence and available minutes, while keeping rest days free.',
    fallback: 'When sessions are planned, Calendar will show them alongside your available study time.', primary: 'Inspect a session', direct: sessionButton },
  { id: 'session', chapter: 6, route: '/calendar', view: 'session', selector: '.task[open] .task-detail > p',
    title: 'Keep control of your plan', text: 'Open a session to see its reason and the options available for changing it.',
    fallback: 'Session controls will appear here when you have a plan.', primary: 'Open Profile', direct: nav('Profile') },
  { id: 'profile', chapter: 7, route: '/profile', selector: '#study-activity-heading, .progress-summary h2',
    title: 'See effort and progress separately', text: 'Profile shows activity and XP separately from mastery. Revisit this tour any time from Help.' },
];
