import type { AssessmentFields } from './assessment';
import { initial, lessons, type Demo, type Task } from './demo';

export const activities = ['Notes', 'Flashcards', 'Quiz'] as const;
export type Activity = typeof activities[number];
export const activityLabels: Record<Activity, string> = { Notes: 'Review notes', Flashcards: 'Review flashcards', Quiz: 'Complete quiz' };
export const ratings = ['Again', 'Hard', 'Good', 'Easy'] as const;
export type Rating = typeof ratings[number];
export type Question = { id: string; question: string; choices: string[]; answer: number; explanation: string };
export type Attempt = AssessmentFields & { id: number; answers: Record<string, { choice: number; checked: boolean }>; submitted: boolean };
export type SessionProgress = {
  started: Partial<Record<Activity, true>>;
  notesReviewed: boolean;
  cardRatings: Record<string, Rating>;
  attempts: Attempt[];
  activeQuizAttempt?: number;
  finished: boolean;
};
export const blankAttempt: Attempt = { id: 1, answers: {}, submitted: false };
export const blankProgress: SessionProgress = { started: {}, notesReviewed: false, cardRatings: {}, attempts: [blankAttempt], finished: false };

const practice: Record<string, [string, string[], number, string][]> = {
  'Quadratic equations': [
    ['What does the zero-product rule say about ab = 0?', ['Both a and b must be one', 'At least one factor must be zero', 'The factors must be equal'], 1, 'A product is zero if at least one of its factors is zero.'],
    ['Which numbers multiply to 6 and add to −5?', ['−2 and −3', '2 and 3', '−1 and −6'], 0, 'The two negative numbers give a positive product and a sum of −5.'],
  ],
  'Cell structure': [
    ['What do ribosomes build?', ['Lipids', 'Proteins', 'Chromosomes'], 1, 'Ribosomes assemble proteins.'],
    ['Where does most aerobic respiration occur in a eukaryotic cell?', ['Mitochondria', 'Cell membrane', 'Nucleus'], 0, 'Mitochondria are the main site of aerobic respiration in eukaryotic cells.'],
  ],
  'Memory and recall': [
    ['What makes practice spaced?', ['Reviewing everything twice in a row', 'Leaving time between reviews', 'Reading without pauses'], 1, 'Spacing means distributing reviews across time.'],
    ['When should you turn over a retrieval flashcard?', ['After trying to recall the answer', 'Before reading the question', 'Immediately after seeing the prompt'], 0, 'Trying to recall first is the retrieval step.'],
  ],
  'Cell membranes': [
    ['What forms the main membrane barrier?', ['A starch layer', 'A phospholipid bilayer', 'A DNA strand'], 1, 'The membrane barrier is a phospholipid bilayer.'],
    ['What passes readily through the bilayer?', ['A small non-polar molecule', 'A large charged protein', 'A sodium ion'], 0, 'Small non-polar molecules can move through the hydrophobic interior.'],
  ],
  'Photosynthesis': [
    ['Which gas is released during photosynthesis?', ['Nitrogen', 'Oxygen', 'Carbon dioxide'], 1, 'Oxygen is released during photosynthesis.'],
    ['What is made using light energy?', ['Sugars', 'Chlorophyll only', 'Water only'], 0, 'The cell uses light energy to make sugars from carbon dioxide and water.'],
  ],
  'Functions': [
    ['How many outputs does a function assign to each input in its domain?', ['Exactly one', 'At least two', 'Any number'], 0, 'Every input in the domain has exactly one output.'],
    ['For f(x) = 2x + 1, what is f(0)?', ['0', '1', '2'], 1, 'Substituting zero leaves 2 × 0 + 1 = 1.'],
  ],
  'Differentiation': [
    ['What does the derivative describe?', ['The average of all outputs', 'The rate of change', 'The input domain'], 1, 'A derivative measures instantaneous rate of change.'],
    ['What is the derivative of x²?', ['2x', 'x', '2x²'], 0, 'The power rule gives 2 × x to the power 1.'],
  ],
  'Research methods': [
    ['What is the dependent variable?', ['The factor manipulated', 'The outcome measured', 'The condition kept fixed'], 1, 'The dependent variable is the measured outcome.'],
    ['Why use controls?', ['To reduce alternative explanations', 'To make every outcome identical', 'To remove the need to measure'], 0, 'Controls help isolate the effect of the independent variable.'],
  ],
  'Cognitive biases': [
    ['What can counter confirmation bias?', ['Ignoring contrary results', 'Looking for disconfirming examples', 'Collecting only familiar sources'], 1, 'Disconfirming examples test rather than reinforce the initial belief.'],
    ['What does confirmation bias favour?', ['Evidence consistent with existing beliefs', 'Randomly selected evidence', 'Every claim equally'], 0, 'The bias gives extra weight to evidence that supports an existing belief.'],
  ],
};

export function getQuestions(lessonKey: string): Question[] {
  const lesson = lessons[lessonKey];
  if (!lesson) return [];
  return [
    { id: 'q1', question: lesson.question, choices: lesson.choices, answer: lesson.answer, explanation: lesson.explanation },
    ...(practice[lessonKey] ?? []).map(([question, choices, answer, explanation], index) => ({ id: `q${index + 2}`, question, choices, answer, explanation })),
  ];
}
export function getCards(questions: Question[]) {
  return questions.map(question => ({ id: `card-${question.id}`, front: question.question, back: question.choices[question.answer] }));
}

export function assignedActivities(task: Task | undefined): readonly Activity[] {
  if (!task) return activities;
  return task.activityPlan ?? initial.tasks.find(seed => seed.id === task.id)?.activityPlan ?? [];
}

export function activityComplete(progress: SessionProgress, activity: Activity, questions: Question[]) {
  if (!questions.length) return false;
  switch (activity) {
    case 'Notes': return progress.notesReviewed;
    case 'Flashcards': return getCards(questions).every(card => Boolean(progress.cardRatings[card.id]));
    case 'Quiz': return progress.attempts.some(attempt => attempt.submitted);
  }
}

export function quizScore(attempt: Attempt, questions: Question[]) {
  return questions.filter(question => attempt.answers[question.id]?.checked && attempt.answers[question.id].choice === question.answer).length;
}
export function canSubmit(attempt: Attempt, questions: Question[]) {
  return questions.length > 0 && questions.every(question => attempt.answers[question.id]?.checked);
}

export function finishSession(demo: Demo, taskId: string): Demo {
  const task = demo.tasks.find(item => item.id === taskId);
  const progress = demo.progress[taskId];
  if (!task || task.done || !progress || progress.finished) return demo;
  const questions = getQuestions(task.lessonKey ?? task.title);
  const assigned = assignedActivities(task);
  if (!assigned.length || !assigned.every(activity => activityComplete(progress, activity, questions))) return demo;
  return { ...demo, progress: { ...demo.progress, [taskId]: { ...progress, finished: true } }, tasks: demo.tasks.map(item => item.id === taskId ? { ...item, done: true } : item) };
}

export function applyProgress(demo: Demo, key: string, change: (previous: SessionProgress) => SessionProgress): Demo {
  const previous = demo.progress[key] ?? blankProgress;
  const next = change(previous);
  if (previous === next) return demo;
  return {
    ...demo,
    progress: { ...demo.progress, [key]: next },
    reviews: demo.reviews + Object.keys(next.cardRatings).length - Object.keys(previous.cardRatings).length,
    quizzes: demo.quizzes + next.attempts.filter(attempt => attempt.submitted).length - previous.attempts.filter(attempt => attempt.submitted).length,
  };
}
