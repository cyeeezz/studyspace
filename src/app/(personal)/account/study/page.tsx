import Link from 'next/link';
import { readWorkspace } from '@/lib/personal-data';
import { State } from '@/components/ui';
import { WorkspaceUnavailable } from '@/components/personal/workspace';
import { ResourceStudy } from '@/components/personal/resource-study';
import { PersonalDiagnostic } from '@/components/personal/assessments';
import { PersonalSubjectSelect, PersonalTopicPicker } from '@/components/personal/study-picker';
import { SessionCard, StudyColumns, StudyHead, StudyModeLinks, type StudyMode } from '@/components/study-layout';

// Same layout as the demo Study page, using the student's own subjects, topics and saved resources.
// Guided sessions follow the student's topics in order; the adaptive planner that schedules them comes later.
export default async function PersonalStudy({ searchParams }: { searchParams: Promise<{ subject?: string; topic?: string; activity?: string; diagnostic?: string; mode?: string }> }) {
  const [data, query] = await Promise.all([readWorkspace(), searchParams]);
  if (!data) return <WorkspaceUnavailable />;
  const subject = data.subjects.find(item => item.id === query.subject) ?? data.subjects[0];
  const topics = data.topics.filter(item => item.subject_id === subject?.id);
  const topic = topics.find(item => item.id === query.topic);
  const activity = query.activity === 'flashcards' || query.activity === 'quiz' || query.activity === 'notes' ? query.activity : undefined;
  const mode: StudyMode = query.mode === 'guided' ? 'Guided study' : query.mode === 'free' ? 'Free study' : query.subject || query.topic ? 'Free study' : 'Guided study';
  const guided = mode === 'Guided study';
  const base = (next: 'guided' | 'free') => `/account/study?mode=${next}${subject ? `&subject=${subject.id}` : ''}`;
  const head = <StudyHead switcher={<StudyModeLinks value={mode} hrefFor={base} />}
    diagnostic={subject && <Link className="text-link" href={`/account/study?subject=${subject.id}&diagnostic=1`}>Take a diagnostic</Link>} />;
  if (subject && query.diagnostic === '1') return <>{head}<StudyColumns main={<PersonalDiagnostic key={subject.id} subject={subject.id} subjectName={subject.name} />}
    aside={<><h2>Diagnostic</h2><div className="card stack"><p className="quiet">Choose topics in {subject.name} to see which to revise first.</p><Link className="button" href={base('free')}>Back to study</Link></div></>} /></>;
  const main = topic && subject
    ? <ResourceStudy key={`${topic.id}-${activity ?? ''}-${guided}`} subject={subject.id} topic={topic.id} initial={activity} guided={guided} subjectName={subject.name} colour={subject.colour} />
    : <section className="card stack"><State>{!subject ? 'Create a subject to start studying.' : guided ? 'Choose a study session to begin.' : 'Choose a topic to open or generate its notes, flashcards and quizzes.'}</State>
      {subject && <Link className="text-link" href={`/account/subjects?subject=${subject.id}&tab=materials`}>Add or manage learning materials</Link>}</section>;
  const aside = guided ? <><h2>Study sessions</h2>
    {subject ? <>
      <div className="card stack"><PersonalSubjectSelect subjects={data.subjects} subject={subject.id} />
        <p className="quiet">Each session works through a topic’s notes, flashcards and quiz. Sessions follow your topics in order until the study planner can schedule them.</p></div>
      {topics.map(item => <SessionCard key={item.id} colour={subject.colour} title={item.title} meta={`${subject.name} · Notes, flashcards and quiz`} detail={item.summary}>
        <Link className="button small" aria-disabled={item.id === topic?.id || undefined} href={`/account/study?mode=guided&subject=${subject.id}&topic=${item.id}`}>{item.id === topic?.id ? 'Session open' : 'Open session'}</Link>
      </SessionCard>)}
      {!topics.length && <State>No topics to study yet.</State>}
    </> : <State>No personal subjects yet.</State>}
    <Link className="button" href="/account/subjects">Manage subjects</Link></>
    : <><h2>Choose a topic</h2>
      <PersonalTopicPicker subjects={data.subjects} topics={data.topics} subject={subject?.id ?? ''} topic={topic?.id ?? ''} />
      <Link className="button" href="/account/subjects">Manage subjects</Link></>;
  return <>{head}<StudyColumns main={main} aside={aside} /></>;
}
