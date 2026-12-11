import type { Preferences } from "./personal-workspace";
import type { SubjectGraph } from "./graph";
import type { Activity, SessionProgress } from "./learning";

export const colours = ['blue', 'lavender', 'mint', 'peach', 'pink', 'yellow'] as const;
export type Colour = typeof colours[number];
export type Subject = { id: string; name: string; colour: Colour; exam: string; extraExams?: { id: string; title: string; date: string }[]; mastery: number | null; topics: string[] };
export type Task = { id: string; subject: string; title: string; lessonKey?: string; topicId?: string; activityPlan?: readonly Activity[]; quizPreset?: 'mixed'; type: string; minutes: number; date: string; done: boolean; reason: string;
  // Personal plans only: supporting explanation and lifecycle status (planned, in_progress, completed, skipped, missed).
  detail?: string; status?: string; progress?: { done: number; total: number };
  // Demo only: a session the visitor moved; replanning keeps it on that date.
  pinned?: boolean };
export type Material = { id: string; subject: string; name: string; sample?: boolean };
export type Demo = { routine?: Preferences; setup?: { stage: number; name: string; timezone: string; firstSubjectId?: string };  subjects: Subject[]; tasks: Task[]; materials: Material[]; availability: number; duration: number; dark: boolean; reviews: number; quizzes: number; progress: Record<string, SessionProgress>; graphs: Record<string, SubjectGraph> };

export function subjectExams(subject: Subject) {
  return [...(subject.exam ? [{ id: subject.id, title: `${subject.name} exam`, date: subject.exam }] : []), ...(subject.extraExams ?? [])];
}

export function dateKey(date: Date) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}
export function fromKey(key: string) {
  return new Date(key + 'T12:00:00');
}
export function addDays(date: Date, days: number) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, 12);
}
export function calendarDays(date: Date, month: boolean) {
  const anchor = month ? new Date(date.getFullYear(), date.getMonth(), 1, 12) : date;
  const first = addDays(anchor, -((anchor.getDay() + 6) % 7));
  return Array.from({ length: month ? 42 : 7 }, (_, index) => addDays(first, index));
}
export function dailySummary(tasks: Task[], day: string) {
  const today = tasks.filter(task => task.date === day);
  const completed = today.filter(task => task.done).length;
  return { today, completed, percent: today.length ? Math.round(completed / today.length * 100) : 0, remaining: today.reduce((sum, task) => sum + (task.done ? 0 : task.minutes), 0) };
}
export const format = (date: Date, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', options).format(date);
export const demoDay = '2026-12-10';
export const initial: Demo = {
  subjects: [
    { id: 'biology', name: 'Biology', colour: 'mint', mastery: 72, exam: '2026-12-15', topics: ['Cell structure', 'Cell membranes', 'Photosynthesis'] },
    { id: 'maths', name: 'Mathematics', colour: 'blue', mastery: 61, exam: '2026-12-18', topics: ['Quadratic equations', 'Functions', 'Differentiation'] },
    { id: 'psychology', name: 'Psychology', colour: 'lavender', mastery: 54, exam: '2026-12-22', topics: ['Memory and recall', 'Research methods', 'Cognitive biases'] },
    { id: 'physics', name: 'Physics', colour: 'peach', mastery: null, exam: '', topics: ['Forces and motion', 'Work and energy'] },
    { id: 'computing', name: 'Computer Science', colour: 'yellow', mastery: null, exam: '', topics: ['Linear search', 'Binary search'] },
  ],
  // Seed sessions. The adaptive planner replaces every unstarted one on load (see demo-engine.ts); only the completed
  // sample session is kept, and these entries still supply the curated mixed-format quiz presets for their topics.
  tasks: [
    { id: 'cell', topicId: 'biology-1', activityPlan: ['Notes'], subject: 'biology', title: 'Cell structure', type: 'Review notes', minutes: 20, date: demoDay, done: true, reason: 'This foundational topic supports your upcoming cell membranes review.' },
    { id: 'quadratic', topicId: 'maths-1', activityPlan: ['Notes', 'Flashcards', 'Quiz'], subject: 'maths', title: 'Quadratic equations', type: 'Practice quiz', minutes: 25, date: demoDay, done: false, reason: 'Your last practice suggested revisiting factorisation before your next exam.' },
    { id: 'memory', topicId: 'psychology-1', activityPlan: ['Flashcards'], subject: 'psychology', title: 'Memory and recall', type: 'Flashcards', minutes: 15, date: demoDay, done: false, reason: 'These flashcards are due for review today.' },
    { id: 'membranes', topicId: 'biology-2', activityPlan: ['Notes'], subject: 'biology', title: 'Cell membranes', type: 'Review notes', minutes: 20, date: '2026-12-11', done: false, reason: 'Build on cell structure while the material is fresh.' },
    { id: 'functions', quizPreset: 'mixed', topicId: 'maths-2', activityPlan: ['Quiz'], subject: 'maths', title: 'Functions', type: 'Practice quiz', minutes: 25, date: '2026-12-14', done: false, reason: 'Practise interpreting function notation before the exam.' },
    { id: 'physics-motion', subject: 'physics', topicId: 'physics-1', activityPlan: ['Notes', 'Flashcards', 'Quiz'], quizPreset: 'mixed', title: 'Forces and motion', type: 'Practice quiz', minutes: 25, date: '2026-12-16', done: false, reason: 'Connect net force with acceleration.' },
    { id: 'computing-search', subject: 'computing', topicId: 'computing-2', activityPlan: ['Notes', 'Flashcards', 'Quiz'], quizPreset: 'mixed', title: 'Binary search', type: 'Practice quiz', minutes: 25, date: '2026-12-17', done: false, reason: 'Trace a search on sorted data.' },
  ],
  materials: [
    { id: 'm1', subject: 'biology', name: 'Cell structure revision.pdf', sample: true },
    { id: 'm2', subject: 'maths', name: 'Quadratic equations notes.pdf', sample: true },
    { id: 'm3', subject: 'psychology', name: 'Memory and recall notes.txt', sample: true },
  ],
  availability: 60, duration: 25, dark: false, quizzes: 8, reviews: 42, progress: {}, graphs: {},
};
export const profileSample = {
  name: 'Maya Chen',
  currentStreak: 4,
  longestStreak: 9,
  xp: 640,
  studyTime: '3 h 20 min',
  mastery: [{ week: 'Week 1', value: 41 }, { week: 'Week 2', value: 49 }, { week: 'Week 3', value: 53 }, { week: 'Week 4', value: 62 }],
  activity: [3, 0, 2, 4, 1, 3, 0, 2, 4, 1, 3, 0, 2, 4, 1, 3, 0, 2, 4, 1, 3, 0, 2, 4, 1, 2, 3, 4],
};

export const lessons: Record<string, { objective: string; notes: string; code?: string; question: string; choices: string[]; answer: number; explanation: string }> = {
  'Cell structure': { objective: 'Explain how a nucleus supports cell function.', notes: 'The nucleus stores genetic information. Ribosomes build proteins. Mitochondria are the main site of aerobic respiration in eukaryotic cells.', question: 'Which structure stores most of the DNA in a eukaryotic cell?', choices: ['Ribosome', 'Nucleus', 'Cell membrane'], answer: 1, explanation: 'The nucleus contains most of the cell’s genetic information.' },
  'Quadratic equations': { objective: 'Solve a quadratic by factorising and applying the zero-product rule.', notes: 'A quadratic has the form ax² + bx + c = 0, with a ≠ 0. To factorise x² − 5x + 6, find two numbers that multiply to 6 and add to −5. This gives (x − 2)(x − 3). When the product is zero, either factor can be zero.', question: 'Which pair solves x² − 5x + 6 = 0?', choices: ['x = −2 or −3', 'x = 1 or 6', 'x = 2 or 3'], answer: 2, explanation: 'The factors are (x − 2) and (x − 3). Setting each factor equal to zero gives x = 2 or x = 3.' },
  'Memory and recall': { objective: 'Distinguish active retrieval from rereading.', notes: 'Retrieval practice means recalling a fact before checking the answer. Leaving time between reviews adds spacing and makes retrieval more effortful.', question: 'Which activity is an example of retrieval practice?', choices: ['Recalling a definition before turning over a card', 'Rereading the same paragraph', 'Highlighting a heading'], answer: 0, explanation: 'Retrieval practice asks you to bring the answer to mind before seeing it.' },
  'Cell membranes': { objective: 'Explain why the membrane is selectively permeable.', notes: 'A phospholipid bilayer separates the cell interior from its surroundings. Small non-polar molecules pass through it readily. Many ions and polar molecules require membrane proteins.', question: 'What helps ions cross the phospholipid bilayer?', choices: ['Ribosomes', 'Membrane transport proteins', 'Chromosomes'], answer: 1, explanation: 'Membrane channels and carriers help ions cross the hydrophobic interior.' },
  'Photosynthesis': { objective: 'Identify the role of light in photosynthesis.', notes: 'Photosynthetic cells use light energy to convert carbon dioxide and water into sugars. Oxygen is released, and chlorophyll absorbs light.', question: 'Which pigment absorbs light for photosynthesis?', choices: ['Haemoglobin', 'Melanin', 'Chlorophyll'], answer: 2, explanation: 'Chlorophyll absorbs light energy that drives photosynthesis.' },
  'Functions': { objective: 'Evaluate a function for a given input.', notes: 'A function assigns exactly one output to each input in its domain. To evaluate f(x) = 2x + 1 at x = 3, replace x by 3.', question: 'If f(x) = 2x + 1, what is f(3)?', choices: ['5', '7', '9'], answer: 1, explanation: 'Substituting 3 gives 2 × 3 + 1 = 7.' },
  'Differentiation': { objective: 'Apply the power rule to a simple expression.', notes: 'Differentiation finds the rate of change of a function. For x raised to the power n, the derivative is n times x raised to the power n − 1.', question: 'What is the derivative of x³?', choices: ['3x²', 'x²', '3x'], answer: 0, explanation: 'Multiply by the original exponent and reduce it by one.' },
  'Research methods': { objective: 'Identify the independent variable in an experiment.', notes: 'An experiment changes an independent variable and measures a dependent variable. Controls help reduce alternative explanations.', question: 'Which variable does the researcher deliberately change?', choices: ['Dependent variable', 'Independent variable', 'Control variable'], answer: 1, explanation: 'The independent variable is manipulated by the researcher.' },
  'Cognitive biases': { objective: 'Recognise confirmation bias in a study scenario.', notes: 'Confirmation bias is the tendency to give greater weight to evidence that fits existing beliefs. Looking for disconfirming examples can help counter it.', question: 'Which is an example of confirmation bias?', choices: ['Selecting sources that only support a prior belief', 'Comparing opposing claims', 'Recording every observation'], answer: 0, explanation: 'Selecting only supporting evidence favours an existing belief.' },
  'Forces and motion': { objective: 'Use net force to calculate acceleration.', notes: 'Newton’s second law links net force to acceleration: F = ma for constant mass. A net force of 12 N on a 3 kg cart gives 4 m/s² in the direction of the net force. Zero net force means constant velocity, which can include rest.', question: 'What happens to the acceleration if the net force doubles at fixed mass?', choices: ['It halves', 'It doubles', 'It stays constant'], answer: 1, explanation: 'Acceleration is proportional to net force when mass is fixed.' },
  'Work and energy': { objective: 'Relate work done to changes in kinetic energy.', notes: 'For a constant force, work is W = Fd cos θ, where θ is the angle between force and displacement. Work is measured in joules. The net work done on an object equals its change in kinetic energy, where Eₖ = ½mv².', question: 'How much work does a 5 N force do over 4 m in the same direction?', choices: ['1.25 J', '9 J', '20 J'], answer: 2, explanation: 'The force and displacement align, so W = 5 × 4 = 20 J.' },
  'Linear search': { objective: 'Trace a linear search and explain its worst-case cost.', notes: 'Linear search checks items in order and works on unsorted data. It returns the first matching index in this example, or −1 when no item matches. The worst case checks all n items, giving O(n) time.', code: 'def linear_search(items, target):\n    for index, item in enumerate(items):\n        if item == target:\n            return index\n    return -1', question: 'What is the worst-case time complexity of linear search?', choices: ['O(1)', 'O(log n)', 'O(n)'], answer: 2, explanation: 'A missing item requires checking every element.' },
  'Binary search': { objective: 'Trace binary search and explain why the input must be sorted.', notes: 'Binary search compares the target to the middle item of a sorted list. Each comparison discards roughly half of the remaining range. With random access, the worst-case search time is O(log n). Here low and high are inclusive, and −1 means absent.', code: 'def binary_search(items, target):\n    low, high = 0, len(items) - 1\n    while low <= high:\n        mid = (low + high) // 2\n        if items[mid] == target:\n            return mid\n        if items[mid] < target:\n            low = mid + 1\n        else:\n            high = mid - 1\n    return -1', question: 'What requirement makes it safe to discard half of the items?', choices: ['The list is sorted', 'All values are positive', 'The list length is even'], answer: 0, explanation: 'Sorted order tells us which half can still contain the target.' },
};


export function restoreDemo(saved: Partial<Demo>): Demo {
  const state = { ...initial, ...saved };
  const addedSubjects = initial.subjects.filter(subject => ['physics', 'computing'].includes(subject.id) && !state.subjects.some(item => item.id === subject.id));
  if (!addedSubjects.length) return state;
  const ids = new Set(addedSubjects.map(subject => subject.id));
  return {
    ...state,
    subjects: [...state.subjects, ...addedSubjects],
    tasks: [...state.tasks, ...initial.tasks.filter(task => ids.has(task.subject) && !state.tasks.some(item => item.id === task.id))],
  };
}
