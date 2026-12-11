'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { BookOpen, Calculator, Brain, Layers, ScanText, ListChecks, X, CircleHelp, CheckCircle2, TriangleAlert, LoaderCircle } from 'lucide-react';
import { assignedActivities } from '@/lib/learning';
import type { Subject, Task } from '@/lib/demo';

export function SubjectIcon({ subject }: { subject: Pick<Subject, "id" | "colour"> }) {
  const Icon = subject.id === 'maths' ? Calculator : subject.id === 'psychology' ? Brain : BookOpen;
  return <span className={`subject-icon tone-${subject.colour}`}><Icon size={20} /></span>;
}
export function Progress({ value, label }: { value: number; label: string }) {
  return <div className="progress" role="progressbar" aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${value}%` }} /></div>;
}
export function Segmented({ options, value, onChange, label }: { options: readonly string[]; value: string; onChange: (value: string) => void; label: string }) {
  return <div className="segmented glass" role="group" aria-label={label}>{options.map(option => <button key={option} type="button" aria-pressed={option === value} onClick={() => onChange(option)}>{option}</button>)}</div>;
}
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const dialog = ref.current; dialog?.showModal(); return () => dialog?.close(); }, []);
  return <dialog ref={ref} className="glass dialog" aria-label={title} onCancel={event => { event.preventDefault(); onClose(); }}><div className="row spread"><h2>{title}</h2><button className="icon-button" aria-label="Close dialog" onClick={onClose}><X size={18} /></button></div>{children}</dialog>;
}
export function State({ children, kind = 'empty' }: { children: ReactNode; kind?: 'empty' | 'success' | 'loading' | 'error' }) {
  const Icon = { empty: CircleHelp, success: CheckCircle2, loading: LoaderCircle, error: TriangleAlert }[kind];
  return <div className={`state state-${kind}`} role={kind === 'error' ? 'alert' : 'status'}><Icon size={17} />{children}</div>;
}
// Planned sessions only (demo tasks have no status): a compact chip separating not started from in progress.
export function TaskStatus({ task }: { task: Task }) {
  const started = task.status === 'in_progress';
  return <span className={`task-chip ${started ? 'task-chip-active' : ''}`}>{started && task.progress ? `In progress · ${task.progress.done}/${task.progress.total}` : started ? 'In progress' : 'Not started'}</span>;
}
export function TaskCard({ task, subject, children }: { task: Task; subject: Subject; children?: ReactNode }) {
  const plan = assignedActivities(task);
  const Icon = plan.length > 1 ? BookOpen : task.type === 'Flashcards' ? Layers : task.type === 'Practice quiz' ? ListChecks : ScanText;
  return <details className={`task tone-${subject.colour}`}><summary><span className="task-icon"><Icon size={20} /></span><span className="task-body"><strong>{task.title}</strong><small>{subject.name} <span>·</span> {plan.length > 1 ? `${plan.length} activities` : task.type} <span>·</span> {task.minutes} min</small></span>{task.done ? <span className="done"><CheckCircle2 size={16} /> Done</span> : task.status === 'skipped' || task.status === 'missed' ? <span className="quiet task-state">{task.status === 'skipped' ? 'Skipped' : 'Missed'}</span> : <>{task.status && <TaskStatus task={task} />}<span className="chevron" aria-hidden>⌄</span></>}</summary><div className="task-detail"><p>{task.reason}</p>{task.detail && <p className="quiet">{task.detail}</p>}{children}</div></details>;
}
