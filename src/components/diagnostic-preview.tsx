'use client';

import Link from 'next/link';
import { useState } from 'react';
import { chooseDiagnosticQuestions } from '@/lib/diagnostic';
import { seedGraph } from '@/lib/graph';
import { applyProgress, blankProgress } from '@/lib/learning';
import { demoQuestionBank } from '@/lib/quiz-bank';
import { learningResource } from '@/lib/resources';
import { useDemo } from './provider';
import { StudyQuiz } from './study-quiz';
import { State } from './ui';

export function DiagnosticPreview({ suggestedSubject }: { suggestedSubject: string | null }) {
  const { state, update } = useDemo();
  const eligible = state.subjects.filter(subject => demoQuestionBank.some(question => question.subjectId === subject.id));
  const [selected, setSelected] = useState(() => eligible.find(subject => subject.id === suggestedSubject)?.id ?? eligible[0]?.id);
  const [open, setOpen] = useState(false);
  const subject = eligible.find(item => item.id === selected);
  const topics = subject ? (state.graphs[subject.id] ?? seedGraph(subject)).topics : [];
  const questions = subject ? chooseDiagnosticQuestions(demoQuestionBank, subject.id, topics.map(topic => topic.id)) : [];
  const anchor = questions[0];
  const resource = anchor && learningResource(anchor.subjectId, anchor.topicId);
  const key = 'diagnostic:' + selected;
  const progress = state.progress[key];
  function start() {
    if (!questions.length) return;
    update(demo => demo.progress[key] ? demo : applyProgress(demo, key, () => ({
      ...blankProgress, activeQuizAttempt: 1, attempts: [{ id: 1, answers: {}, responses: {}, mode: 'Diagnostic', submitted: false, questionIds: questions.map(question => question.id) }],
    })));
    setOpen(true);
  }

  return <>
    <div className="page-head"><h1>Sample diagnostic</h1><p>Use seeded questions to see what you already understand and what to revise next.</p></div>
    <section className="card stack narrow">
      <label>Sample subject<select value={selected} onChange={event => { setSelected(event.target.value); setOpen(false); }}>{eligible.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      {!anchor || !resource ? <State>No sample questions for the current topics.</State> : <>
        {!open && <>
          <p>{questions.length} seeded questions across {new Set(questions.map(question => question.topicId)).size} topics. Feedback appears after submission. You can leave and resume in this browser.</p>
          <p className="quiet">No upload is needed. Sample materials are already in the demo.</p>
          <button className="button primary" onClick={start}>{progress?.attempts.at(-1)?.submitted ? 'View diagnostic results' : progress ? 'Resume diagnostic' : 'Start diagnostic'}</button>
        </>}
        {open && progress && <StudyQuiz key={key} resource={resource} progress={progress} diagnosticTopics={topics}
          save={change => update(demo => applyProgress(demo, key, change))} />}
      </>}
      <Link className="text-link" href={selected ? `/study?subject=${selected}` : '/study'}>Back to study</Link>
    </section>
  </>;
}
