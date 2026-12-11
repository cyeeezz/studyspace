import Link from 'next/link';
import { KnowledgeMap } from '@/components/knowledge-map';
import { State, SubjectIcon } from '@/components/ui';
import { ConfirmChange, ExamFields, SubjectFields, TopicFields } from '@/components/personal/fields';
import { PersonalMaterials } from '@/components/personal/materials';
import { PersonalForm } from '@/components/personal/form';
import { examLabel, WorkspaceUnavailable } from '@/components/personal/workspace';
import { movePersonalTopic, savePersonal } from '@/app/personal/actions';
import { analysisAvailability, readTopicCitations } from '@/lib/analysis/server';
import { personalIdentity, readWorkspace } from '@/lib/personal-data';
import type { SubjectGraph } from '@/lib/graph';

export default async function PersonalSubjects({ searchParams }: { searchParams: Promise<{ subject?: string; material?: string }> }) {
  const [data, query] = await Promise.all([readWorkspace(), searchParams]);
  if (!data) return <WorkspaceUnavailable />;
  const subject = data.subjects.find(item => item.id === query.subject) ?? data.subjects[0];
  const topics = data.topics.filter(item => item.subject_id === subject?.id);
  const exams = data.exams.filter(item => item.subject_id === subject?.id);
  const edges = data.edges.filter(item => item.subject_id === subject?.id);
  const title = (id: string) => topics.find(item => item.id === id)?.title;
  const identity = subject && topics.length ? await personalIdentity() : null;
  const citations = identity && subject ? await readTopicCitations({ client: identity.client, owner: identity.user.id, subject: subject.id }, topics.map(topic => topic.id)) : {};
  const graph: SubjectGraph = {
    topics: topics.map((topic, index) => ({
      id: topic.id, title: topic.title, summary: topic.summary || 'No summary yet.',
      subtopics: topics.filter(child => child.parent_id === topic.id).map(child => child.title),
      mastery: null, priority: 'Unrated', minutes: null, sources: citations[topic.id],
      position: { x: topic.position_x ?? index % 2 * 252, y: topic.position_y ?? Math.floor(index / 2) * 117 + index % 2 * 35 },
    })),
    edges: edges.map(edge => ({ id: edge.id, source: edge.source_id, target: edge.target_id, kind: edge.kind })),
  };
  return <>
    <div className="page-head"><h1>Subjects</h1><p>Organise your exams, topics and knowledge map.</p></div>
    <div className="row wrap" aria-label="Choose subject">{data.subjects.map(item => <Link className={`button ${item.id === subject?.id ? 'primary' : ''}`} aria-current={item.id === subject?.id ? 'page' : undefined} key={item.id} href={`/account/subjects?subject=${item.id}`}>{item.name}</Link>)}</div>
    <div className="dashboard page-gap">
      {subject ? <section className="card stack" key={subject.id}><div className="row"><SubjectIcon subject={subject} /><h2>{subject.name}</h2></div>
        <a className="text-link" href="#materials">Materials</a>
        <details className="personal-edit"><summary>Edit subject</summary><SubjectFields subject={subject} /></details>
        <ConfirmChange operation="archive" id={subject.id} label="Archive subject" />
        <h3>Exams</h3>
        {!exams.length && <State>No exams for this subject.</State>}
        {exams.map(exam => <div className="reading stack" key={exam.id}><strong>{exam.title} · {examLabel(exam.exam_date)}</strong>
          {exam.reminder_date && <small>Reminder date · {examLabel(exam.reminder_date)}</small>}
          <details className="personal-edit"><summary>Edit exam</summary><ExamFields subject={subject.id} exam={exam} /></details>
          <ConfirmChange operation="remove-exam" subject={subject.id} id={exam.id} label="Remove exam" />
        </div>)}
        <details className="personal-edit"><summary>Add an exam</summary><ExamFields subject={subject.id} /></details>
      </section> : <State>No personal subjects yet.</State>}
      <aside className="card stack"><h2>Create a subject</h2><SubjectFields /></aside>
    </div>
    {subject && <div key={subject.id} className="stack page-gap">
      <section className="card stack" id="knowledge-map"><h2>Knowledge map</h2>
        <KnowledgeMap subject={{ ...subject, exam: '', mastery: null, topics: [] }} personal={{ graph, move: movePersonalTopic.bind(null, subject.id) }} />
      </section>
      <div className="dashboard">
        <section className="card stack"><h2>Topics</h2>
          {topics.map(topic => <div className="reading stack" key={topic.id}><strong>{topic.title}</strong>
            {topic.summary && <p>{topic.summary}</p>}{topic.objectives && <p>{topic.objectives}</p>}
            <details className="personal-edit"><summary>Edit topic</summary><TopicFields subject={subject.id} topic={topic} topics={topics} /></details>
            <ConfirmChange operation="remove-topic" subject={subject.id} id={topic.id} label="Remove topic" />
          </div>)}
          <details className="personal-edit"><summary>Add a manual topic</summary><TopicFields subject={subject.id} topics={topics} /></details>
        </section>
        <section className="card stack"><h2>Relationships</h2>
          {edges.map(edge => <div className="reading stack" key={edge.id}><p>{title(edge.source_id)} {edge.kind === 'related' ? '↔' : '→'} {title(edge.target_id)}</p>
            <ConfirmChange operation="remove-relationship" subject={subject.id} id={edge.id} label="Remove relationship" />
          </div>)}
          {topics.length < 2 ? <State>Add two topics to connect them.</State> : <PersonalForm action={savePersonal.bind(null, 'relationship', { subject: subject.id })} label="Save relationship">
            <label>From topic<select name="source_id">{topics.map(topic => <option value={topic.id} key={topic.id}>{topic.title}</option>)}</select></label>
            <label>To topic<select name="target_id" defaultValue={topics[1].id}>{topics.map(topic => <option value={topic.id} key={topic.id}>{topic.title}</option>)}</select></label>
            <label>Relationship type<select name="kind"><option value="prerequisite">Prerequisite → dependent</option><option value="related">Related topics</option></select></label>
          </PersonalForm>}
        </section>
      </div>
      <PersonalMaterials subject={subject.id} name={subject.name} topics={topics} initialMaterial={query.material} analysis={analysisAvailability()} />
    </div>}
  </>;
}
