'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { DemoRoutine } from '@/components/demo-routine';
import { FirstWeek, SetupFrame } from '@/components/setup-frame';
import { SetupProfileFields, SetupSubjectFields } from '@/components/personal/setup-fields';
import { useDemo } from '@/components/provider';
import { addDays, dateKey, demoDay, format, fromKey, profileSample } from '@/lib/demo';
import { demoRoutine } from '@/lib/demo-routine';
import { seedGraph } from '@/lib/graph';
import { examInput, profileInput, subjectInput, topicInput } from '@/lib/personal-workspace';
import { routineDescription } from '@/lib/study-routine';

export default function DemoSetup() {
  const { state, update } = useDemo();
  const [view, setView] = useState<number>();
  const [error, setError] = useState('');
  const saved = state.setup;
  const stage = view ?? saved?.stage ?? 1;
  const subject = state.subjects.find(item => item.id === saved?.firstSubjectId);
  const week = state.tasks.filter(task => task.date >= demoDay && task.date <= dateKey(addDays(fromKey(demoDay), 6)));
  const topics = subject ? (state.graphs[subject.id] ?? seedGraph(subject)).topics : [];

  function go(next: number) {
    setError('');
    setView(next);
    update(demo => ({ ...demo, setup: { name: profileSample.name, timezone: 'UTC', ...demo.setup, stage: Math.max(next, demo.setup?.stage ?? 1) } }));
  }

  function save(event: FormEvent<HTMLFormElement>, kind: 'profile' | 'subject' | 'exam' | 'topic') {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    setError('');
    if (kind === 'profile') {
      const input = profileInput.safeParse({ ...values, appearance: state.dark ? 'dark' : 'light' });
      if (!input.success) { setError('Enter a name and a valid time zone.'); return; }
      update(demo => ({ ...demo, setup: { ...demo.setup, name: input.data.display_name, timezone: input.data.timezone, stage: Math.max(demo.setup?.stage ?? 1, 2) } }));
      setView(2);
    } else if (kind === 'subject') {
      const input = subjectInput.safeParse(values);
      if (!input.success) { setError('Enter a subject name and colour.'); return; }
      const id = crypto.randomUUID();
      update(demo => {
        const setup = demo.setup;
        if (!setup || setup.firstSubjectId) return demo;
        const existing = demo.subjects.find(item => item.name.toLowerCase() === input.data.name.toLowerCase());
        return { ...demo, setup: { ...setup, firstSubjectId: existing?.id ?? id },
          subjects: existing ? demo.subjects : [...demo.subjects, { ...input.data, id, exam: '', mastery: null, topics: [] }] };
      });
    } else if (kind === 'exam' && subject) {
      const input = examInput.safeParse({ ...values, reminder_date: '' });
      if (!input.success) { setError('Enter an exam title and date.'); return; }
      if (subject.extraExams?.some(exam => exam.title.toLowerCase() === input.data.title.toLowerCase() && exam.date === input.data.exam_date)) { setError('This exam is already saved for that date.'); return; }
      const id = crypto.randomUUID();
      update(demo => ({ ...demo, subjects: demo.subjects.map(item => item.id === subject.id && !item.extraExams?.some(exam => exam.title.toLowerCase() === input.data.title.toLowerCase() && exam.date === input.data.exam_date)
        ? { ...item, extraExams: [...(item.extraExams ?? []), { id, title: input.data.title, date: input.data.exam_date }] } : item) }));
      form.reset();
    } else if (kind === 'topic' && subject) {
      const input = topicInput.safeParse({ ...values, summary: '', objectives: '', difficulty: '', parent_id: '' });
      if (!input.success) { setError('Enter a topic title.'); return; }
      if (topics.some(topic => topic.title.toLowerCase() === input.data.title.toLowerCase())) { setError('This topic is already saved.'); return; }
      const id = crypto.randomUUID();
      update(demo => {
        const graph = demo.graphs[subject.id] ?? seedGraph(subject);
        if (graph.topics.some(topic => topic.title.toLowerCase() === input.data.title.toLowerCase())) return demo;
        return { ...demo, graphs: { ...demo.graphs, [subject.id]: { ...graph, topics: [...graph.topics, {
          id, title: input.data.title, summary: 'No sample summary yet.', subtopics: [], mastery: null, priority: 'Unrated', minutes: null,
          position: { x: 0, y: Math.max(-117, ...graph.topics.map(topic => topic.position.y)) + 117 },
        }] } } };
      });
      form.reset();
    }
  }

  return <SetupFrame stage={stage} exit="/demo">
    {stage === 1 && <form className="stack personal-form" onSubmit={event => save(event, 'profile')}>
      <SetupProfileFields suggestion={profileSample.name} profile={{ display_name: saved?.name ?? '', timezone: saved?.timezone ?? 'UTC', appearance: state.dark ? 'dark' : 'light' }} />
      <button className="button primary">Continue</button>
    </form>}
    {stage === 2 && <DemoRoutine setup onSaved={back => go(back ? 1 : 3)} />}
    {stage === 3 && <>
      {subject ? <strong>{subject.name}</strong> : <form className="stack personal-form" onSubmit={event => save(event, 'subject')}>
        <SetupSubjectFields />
        <button className="button primary">Save subject</button>
      </form>}
      {subject && <>
        <details className="personal-edit"><summary>Add an upcoming exam</summary><form className="stack personal-form" onSubmit={event => save(event, 'exam')}>
          <label>Exam title<input name="title" maxLength={100} required /></label><label>Exam date<input name="exam_date" type="date" required /></label><button className="button">Add exam</button>
        </form>{subject.extraExams?.map(exam => <p key={exam.id}>{exam.title} · {format(fromKey(exam.date), { dateStyle: 'medium' })}</p>)}</details>
        <details className="personal-edit"><summary>Add a topic manually</summary><form className="stack personal-form" onSubmit={event => save(event, 'topic')}>
          <label>Topic title<input name="title" maxLength={80} required /></label><button className="button">Add topic</button>
        </form>{topics.map(topic => <p key={topic.id}>{topic.title}</p>)}</details>
      </>}
      <div className="setup-actions"><button className="button" onClick={() => go(2)}>Back</button><button className="button primary" onClick={() => go(4)}>{subject ? 'Continue' : 'Skip for now'}</button></div>
    </>}
    {stage === 4 && <>
      <dl className="setup-review"><div><dt>About you</dt><dd>{saved?.name}</dd></div><div><dt>Study routine</dt><dd>{routineDescription(demoRoutine(state))}</dd></div><div><dt>First subject</dt><dd>{subject?.name ?? 'Skipped'}{subject?.extraExams?.map(exam => <small className="block" key={exam.id}>{exam.title} · {format(fromKey(exam.date), { dateStyle: 'medium' })}</small>)}</dd></div><FirstWeek sample sessions={week.length} minutes={week.reduce((sum, task) => sum + task.minutes, 0)} /></dl>
      <div className="row wrap"><Link className="text-link" href="/study?diagnostic=1">Try a sample diagnostic</Link></div>
      <div className="setup-actions"><button className="button" onClick={() => go(3)}>Back</button><Link className="button primary" href="/demo">Enter Studyspace</Link></div>
    </>}
    {error && <p role="alert" className="danger">{error}</p>}
  </SetupFrame>;
}
