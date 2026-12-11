import Link from 'next/link';
import { ArrowRight, Pencil, Plus } from 'lucide-react';
import { KnowledgeMap } from '@/components/knowledge-map';
import { State } from '@/components/ui';
import { MasteryBadge, SubjectMasteryBar } from '@/components/mastery-view';
import { SubjectCards, SubjectHeader, SubjectStudyActions, SubjectTabLinks, TopicCards, subjectTabs, tabKeys, type SubjectTab } from '@/components/subject-view';
import { DialogButton } from '@/components/personal/dialog-button';
import { ConfirmChange, ExamFields, SubjectFields, TopicFields } from '@/components/personal/fields';
import { PersonalMaterials } from '@/components/personal/materials';
import { PersonalForm } from '@/components/personal/form';
import { examLabel, WorkspaceUnavailable } from '@/components/personal/workspace';
import { movePersonalTopic, savePersonal, savePersonalRelationships } from '@/app/personal/actions';
import { analysisAvailability, readTopicCitations } from '@/lib/analysis/server';
import { readPersonalMastery, personalIdentity, readWorkspace } from '@/lib/personal-data';
import type { SubjectGraph } from '@/lib/graph';

export default async function PersonalSubjects({ searchParams }: { searchParams: Promise<{ subject?: string; material?: string; tab?: string }> }) {
  const [data, query] = await Promise.all([readWorkspace(), searchParams]);
  if (!data) return <WorkspaceUnavailable />;
  const subject = data.subjects.find(item => item.id === query.subject) ?? data.subjects[0];
  const topics = data.topics.filter(item => item.subject_id === subject?.id);
  const exams = data.exams.filter(item => item.subject_id === subject?.id);
  const edges = data.edges.filter(item => item.subject_id === subject?.id);
  const title = (id: string) => topics.find(item => item.id === id)?.title;
  // A material link opens the Materials tab; otherwise Topics is the default, as in the demo.
  const tab: SubjectTab = subjectTabs.find(item => tabKeys[item] === query.tab) ?? (query.material ? 'Materials' : 'Topics');
  const href = (id: string, view?: string) => `/account/subjects?subject=${id}${view && view !== 'topics' ? `&tab=${view}` : ''}`;
  const identity = subject && topics.length && tab === 'Knowledge Map' ? await personalIdentity() : null;
  const citations = identity && subject ? await readTopicCitations({ client: identity.client, owner: identity.user.id, subject: subject.id }, topics.map(topic => topic.id)) : {};
  const mastery = await readPersonalMastery();
  const summary = subject ? mastery?.subjects[subject.id] : undefined;
  const graph: SubjectGraph = {
    topics: topics.map((topic, index) => ({
      id: topic.id, title: topic.title, summary: topic.summary || 'No summary yet.',
      subtopics: topics.filter(child => child.parent_id === topic.id).map(child => child.title),
      mastery: mastery?.topics[topic.id]?.mastery ?? null, priority: 'Unrated', minutes: null, sources: citations[topic.id],
      masteryView: mastery?.topics[topic.id] && { ...mastery.topics[topic.id], parentTitle: topic.parent_id ? title(topic.parent_id) ?? null : null },
      position: { x: topic.position_x ?? index % 2 * 252, y: topic.position_y ?? Math.floor(index / 2) * 117 + index % 2 * 35 },
    })),
    edges: edges.map(edge => ({ id: edge.id, source: edge.source_id, target: edge.target_id, kind: edge.kind })),
  };
  const study = (topic: string, activity: string) => `/account/study?subject=${subject?.id}&topic=${topic}&activity=${activity}`;
  return <>
    <div className="page-head row spread"><div><h1>Subjects</h1><p>Organise your topics, materials and exams.</p></div>
      <DialogButton label="Add subject" title="Add subject" primary icon={<Plus size={18} />}><SubjectFields /></DialogButton></div>
    {data.subjects.length ? <SubjectCards items={data.subjects.map(item => ({ ...item, mastery: mastery?.subjects[item.id]?.mastery ?? null, detail: mastery?.subjects[item.id]?.label }))} selected={subject?.id} hrefFor={id => href(id)} />
      : <State>No personal subjects yet. Add a subject to begin.</State>}
    {subject && <section className="card stack page-gap detail-card" key={subject.id}>
      <SubjectHeader name={subject.name} detail={exams.length ? exams.map(exam => `${exam.title} · ${examLabel(exam.exam_date)}`).join(' · ') : 'No exam scheduled'}
        action={<DialogButton label="Edit" title="Edit subject" icon={<Pencil size={16} />}>
          <SubjectFields subject={subject} />
          <h3>Exams</h3>
          {!exams.length && <State>No exams for this subject.</State>}
          {exams.map(exam => <div className="reading stack" key={exam.id}><strong>{exam.title} · {examLabel(exam.exam_date)}</strong>
            {exam.reminder_date && <small>Reminder date · {examLabel(exam.reminder_date)}</small>}
            <details className="personal-edit"><summary>Edit exam</summary><ExamFields subject={subject.id} exam={exam} /></details>
            <ConfirmChange operation="remove-exam" subject={subject.id} id={exam.id} label="Remove exam" />
          </div>)}
          <details className="personal-edit"><summary>Add an exam</summary><ExamFields subject={subject.id} /></details>
          <ConfirmChange operation="archive" id={subject.id} label="Archive subject" />
        </DialogButton>} />
      {/* As in the demo, the bar appears only once the subject has assessed topics. */}
      {summary?.mastery != null && <SubjectMasteryBar value={summary.mastery} label={summary.label} />}
      <SubjectTabLinks value={tab} hrefFor={view => href(subject.id, view)} />

      {tab === 'Topics' && <>
        <TopicCards colour={subject.colour} empty="No topics yet. Analyse a document in Materials or add a topic manually." topics={topics.map(topic => ({
          id: topic.id, title: topic.title, summary: topic.summary,
          badge: mastery?.topics[topic.id] && <MasteryBadge state={mastery.topics[topic.id].state} mastery={mastery.topics[topic.id].mastery} confidence={mastery.topics[topic.id].confidence} />,
          actions: <div className="row wrap"><Link className="text-link" href={study(topic.id, 'notes')}>Open notes <ArrowRight size={15} /></Link>
            <Link className="text-link" href={study(topic.id, 'flashcards')}>Flashcards <ArrowRight size={15} /></Link>
            <Link className="text-link" href={study(topic.id, 'quiz')}>Quiz <ArrowRight size={15} /></Link></div>,
        }))} />
        <details className="personal-edit"><summary>Manage topics and relationships</summary><div className="stack">
          {topics.map(topic => <div className="reading stack" key={topic.id}><strong>{topic.title}</strong>
            {topic.objectives && <p>{topic.objectives}</p>}
            <details className="personal-edit"><summary>Edit topic</summary><TopicFields subject={subject.id} topic={topic} topics={topics} /></details>
            <ConfirmChange operation="remove-topic" subject={subject.id} id={topic.id} label="Remove topic" />
          </div>)}
          <details className="personal-edit"><summary>Add a manual topic</summary><TopicFields subject={subject.id} topics={topics} /></details>
          <h3>Relationships</h3>
          {edges.map(edge => <div className="reading stack" key={edge.id}><p>{title(edge.source_id)} {edge.kind === 'related' ? '↔' : '→'} {title(edge.target_id)}</p>
            <ConfirmChange operation="remove-relationship" subject={subject.id} id={edge.id} label="Remove relationship" />
          </div>)}
          {topics.length < 2 ? <State>Add two topics to connect them.</State> : <PersonalForm action={savePersonal.bind(null, 'relationship', { subject: subject.id })} label="Save relationship">
            <label>From topic<select name="source_id">{topics.map(topic => <option value={topic.id} key={topic.id}>{topic.title}</option>)}</select></label>
            <label>To topic<select name="target_id" defaultValue={topics[1].id}>{topics.map(topic => <option value={topic.id} key={topic.id}>{topic.title}</option>)}</select></label>
            <label>Relationship type<select name="kind"><option value="prerequisite">Prerequisite → dependent</option><option value="related">Related topics</option></select></label>
          </PersonalForm>}
        </div></details>
      </>}
      {tab === 'Knowledge Map' && <div id="knowledge-map"><KnowledgeMap subject={{ ...subject, exam: '', mastery: null, topics: [] }} personal={{ graph, move: movePersonalTopic.bind(null, subject.id), saveRelationships: savePersonalRelationships.bind(null, subject.id) }} /></div>}
      {tab === 'Materials' && <PersonalMaterials embedded subject={subject.id} name={subject.name} topics={topics} initialMaterial={query.material} analysis={analysisAvailability()} />}
      {tab === 'Study' && <SubjectStudyActions studyHref={`/account/study?mode=free&subject=${subject.id}`} diagnosticLabel="Take a diagnostic"
        diagnosticHref={topics.length > 0 ? `/account/study?subject=${subject.id}&diagnostic=1` : undefined} />}
    </section>}
  </>;
}
