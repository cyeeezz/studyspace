import type { AssessmentFields } from './assessment';
import { initial, type Demo, type Task } from './demo';
import { taskResource, type LearningResource } from './resources';
export { getQuestions, getCards } from './resources';
import type { Question } from './resources';

export const activities = ['Notes', 'Flashcards', 'Quiz'] as const;
export type Activity = typeof activities[number];
export const activityLabels: Record<Activity, string> = { Notes: 'Review notes', Flashcards: 'Review flashcards', Quiz: 'Complete quiz' };
export const ratings = ['Again', 'Hard', 'Good', 'Easy'] as const;
export type Rating = typeof ratings[number];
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

export function assignedActivities(task: Task | undefined): readonly Activity[] {
  if (!task) return activities;
  return task.activityPlan ?? initial.tasks.find(seed => seed.id === task.id)?.activityPlan ?? [];
}

export function assignedQuizPreset(task: Task) {
  return task.quizPreset ?? initial.tasks.find(seed => seed.id === task.id)?.quizPreset;
}

export function activityComplete(progress: SessionProgress, activity: Activity, resource: LearningResource | undefined) {
  if (!resource) return false;
  switch (activity) {
    case 'Notes': return progress.notesReviewed;
    case 'Flashcards': return resource.cards.length > 0 && resource.cards.every(card => Boolean(progress.cardRatings[card.id]));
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
  const resource = taskResource(task);
  const assigned = assignedActivities(task);
  if (!assigned.length || !assigned.every(activity => activityComplete(progress, activity, resource))) return demo;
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
