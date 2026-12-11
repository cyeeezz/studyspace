import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { TaskCard } from '../src/components/ui';
import { sessionTask, statusLabel, taskStatusText } from '../src/lib/planner/view';
import type { SessionView } from '../src/lib/planner/engine';

const session = (status: SessionView['status'], done: SessionView['done']): SessionView => ({
  id: 's', subjectId: 'bio', topicId: 't', date: '2026-12-11', minutes: 25, activities: ['notes', 'flashcards'], done, status, pinned: false, reason: 'Needs work.', detail: '',
});
const card = (value: SessionView) => renderToStaticMarkup(createElement(TaskCard, { task: sessionTask(value, 'Cellular Respiration'), subject: { id: 'bio', name: 'Biology', colour: 'mint' } as never }));

describe('planned session status on Home, Calendar and Guided Study', () => {
  it('separates not started, in progress (with activity progress) and completed sessions', () => {
    expect(card(session('planned', []))).toContain('Not started');
    expect(card(session('in_progress', ['notes']))).toContain('In progress · 1/2');
    expect(card(session('completed', ['notes', 'flashcards']))).toContain('Done');
    expect(card(session('completed', ['notes', 'flashcards']))).not.toContain('In progress');
  });

  it('uses the same wording in the Calendar agenda and the Guided Study list', () => {
    const value = session('in_progress', ['notes']);
    expect(taskStatusText(sessionTask(value, 'x'))).toBe('In progress · 1 of 2 activities complete');
    expect(statusLabel(value)).toBe('In progress · 1 of 2 activities complete');
    expect(taskStatusText(sessionTask(session('planned', []), 'x'))).toBe('Not started');
    expect(statusLabel(session('planned', []))).toBe('Not started');
  });

  it('leaves demo tasks, which have no status, unchanged', () => {
    const demo = renderToStaticMarkup(createElement(TaskCard, { task: { id: 'd', subject: 'bio', title: 'Cells', type: 'Review notes', minutes: 20, date: '2026-12-10', done: false, reason: 'r' }, subject: { id: 'bio', name: 'Biology', colour: 'mint' } as never }));
    expect(demo).not.toContain('task-chip');
  });
});
