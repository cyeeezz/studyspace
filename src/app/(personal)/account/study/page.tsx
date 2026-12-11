import Link from 'next/link';
import { readWorkspace } from '@/lib/personal-data';
import { State } from '@/components/ui';
import { WorkspaceUnavailable } from '@/components/personal/workspace';
import { ResourceStudy } from '@/components/personal/resource-study';
import { PersonalDiagnostic } from '@/components/personal/assessments';

export default async function PersonalStudy({ searchParams }: { searchParams: Promise<{ subject?: string; topic?: string; activity?: string; diagnostic?: string }> }) {
  const [data, query] = await Promise.all([readWorkspace(), searchParams]);
  if (!data) return <WorkspaceUnavailable />;
  const subject = data.subjects.find(item => item.id === query.subject) ?? data.subjects[0];
  const topics = data.topics.filter(item => item.subject_id === subject?.id);
  const topic = topics.find(item => item.id === query.topic);
  const activity = query.activity === 'flashcards' || query.activity === 'quiz' || query.activity === 'notes' ? query.activity : undefined;
  return <>
    <div className="page-head"><h1>Study</h1><p>Choose a personal subject and topic.</p>{subject && query.diagnostic !== '1' && <Link className="text-link" href={`/account/study?subject=${subject.id}&diagnostic=1`}>Take a diagnostic</Link>}</div>
    <div className="dashboard">{subject && query.diagnostic === '1' ? <PersonalDiagnostic key={subject.id} subject={subject.id} subjectName={subject.name} /> : topic && subject ? <ResourceStudy key={`${topic.id}-${activity ?? ''}`} subject={subject.id} topic={topic.id} initial={activity} /> : <section className="card stack"><h2>Learning resources</h2>
      <State>Choose a topic to open or generate its notes and flashcards.</State>
    {subject && <Link className="text-link" href={`/account/subjects?subject=${subject.id}&tab=materials`}>Add or manage learning materials</Link>}
    {subject && <p>Not sure where to start? <Link className="text-link" href={`/account/study?subject=${subject.id}&diagnostic=1`}>Take a diagnostic</Link> across several topics.</p>}</section>}<aside className="card stack"><h2>Subjects</h2>
      {data.subjects.map(item => <Link key={item.id} className={`button ${subject?.id === item.id ? 'primary' : ''}`} href={`/account/study?subject=${item.id}${query.diagnostic === '1' ? '&diagnostic=1' : ''}`}>{item.name}</Link>)}
      {!data.subjects.length && <State>No personal subjects yet.</State>}
      <h2>Topics</h2>
      {topics.map(item => <Link key={item.id} className="text-link" aria-current={topic?.id === item.id ? 'page' : undefined} href={`/account/study?subject=${item.subject_id}&topic=${item.id}`}>{item.title}</Link>)}
      {!topics.length && <State>No topics to study yet.</State>}
      <Link className="button" href="/account/subjects">Manage subjects</Link>
    </aside></div>
  </>;
}
