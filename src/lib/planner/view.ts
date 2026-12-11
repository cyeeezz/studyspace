import type { Task } from '../demo';
import type { SessionView } from './engine';

// Saved plan sessions in the shared Task shape, so Home, Calendar and Study reuse the demo's presentation.
export const activityNames = { notes: 'Notes', flashcards: 'Flashcards', quiz: 'Quiz' } as const;
export const sessionHref = (session: Pick<SessionView, 'id' | 'subjectId'>) => `/account/study?mode=guided&session=${session.id}`;

export function sessionTask(session: SessionView, title: string): Task {
  const names = session.activities.map(activity => activityNames[activity]);
  return {
    id: session.id, subject: session.subjectId, title, topicId: session.topicId, activityPlan: names,
    type: names.length === 1 ? names[0] : names.join(', '), minutes: session.minutes, date: session.date,
    done: session.status === 'completed', reason: session.reason, detail: session.detail || undefined, status: session.status,
    progress: { done: session.done.length, total: session.activities.length },
  };
}

// One wording for session status on Home, Calendar and Guided Study.
// What a student needs before a plan can be made, in the order they usually do it, with the next action.
export function planReadiness(readiness: { subjects: number; topics: number; studyable: number; minutes: number } | undefined, subject?: string) {
  const materials = subject ? `/account/subjects?subject=${subject}&tab=materials` : '/account/subjects';
  if (!readiness) return null;
  if (!readiness.subjects) return { text: 'Add your first subject to get a study plan.', label: 'Add a subject', href: '/account/subjects' };
  if (!readiness.minutes) return { text: 'Choose your study days and minutes so the plan knows how much time you have.', label: 'Set your study routine', href: '/account/profile' };
  if (!readiness.topics) return { text: 'Add topics to your subject: analyse a document, or add a topic by hand.', label: 'Add learning material', href: materials };
  if (!readiness.studyable) return { text: 'Your topics need learning material before they can be scheduled. Analyse a document that covers them.', label: 'Add learning material', href: materials };
  return null;
}

export const statusNames: Record<string, string> = { planned: 'Not started', in_progress: 'In progress', completed: 'Completed', skipped: 'Skipped', missed: 'Missed' };
export const taskStatusText = (task: Task) => task.status === 'in_progress' && task.progress ? `In progress · ${task.progress.done} of ${task.progress.total} activities complete` : statusNames[task.status ?? 'planned'] ?? 'Not started';

export function statusLabel(session: Pick<SessionView, 'status' | 'done' | 'activities' | 'pinned'>) {
  switch (session.status) {
    case 'completed': return 'Completed';
    case 'in_progress': return `In progress · ${session.done.length} of ${session.activities.length} activities complete`;
    case 'skipped': return 'Skipped';
    case 'missed': return 'Missed';
    default: return session.pinned ? 'Not started · moved by you' : 'Not started';
  }
}
