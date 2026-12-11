import Link from 'next/link';
import { personalIdentity, readPersonalMastery, readWorkspace } from '@/lib/personal-data';
import { chooseGuidedSession, sessionComplete, sessionStarted } from '@/lib/study/guided-session';
import { readSessionProgress } from '@/lib/study/server';
import { State } from '@/components/ui';
import { WorkspaceUnavailable } from '@/components/personal/workspace';
import { ResourceStudy } from '@/components/personal/resource-study';
import { PersonalDiagnostic } from '@/components/personal/assessments';
import { SubjectTabs } from '@/components/subject-tabs';
import { MasteryBadge } from '@/components/mastery-view';
import { SessionCard, StudyColumns, StudyHead, StudyModeLinks, TopicList, type StudyMode } from '@/components/study-layout';

// Same layout as the demo Study page, using the student's own subjects, topics and saved resources.
// Guided study opens a session automatically, as the demo does: an unfinished session to resume, else the next
// unfinished topic in order (chooseGuidedSession; replaced by the adaptive planner in Milestone 5B). Opening a
// session only reads saved resources. A diagnostic is optional.
export default async function PersonalStudy({ searchParams }: { searchParams: Promise<{ subject?: string; topic?: string; activity?: string; diagnostic?: string; mode?: string }> }) {
  const [data, query, mastery] = await Promise.all([readWorkspace(), searchParams, readPersonalMastery()]);
  const level = (id: string) => mastery?.topics[id] ? { state: mastery.topics[id].state, mastery: mastery.topics[id].mastery, confidence: mastery.topics[id].confidence } : undefined;
  if (!data) return <WorkspaceUnavailable />;
  const subject = data.subjects.find(item => item.id === query.subject) ?? data.subjects[0];
  const topics = data.topics.filter(item => item.subject_id === subject?.id);
  const activity = query.activity === 'flashcards' || query.activity === 'quiz' || query.activity === 'notes' ? query.activity : undefined;
  const mode: StudyMode = query.mode === 'guided' ? 'Guided study' : query.mode === 'free' ? 'Free study' : query.subject || query.topic ? 'Free study' : 'Guided study';
  const guided = mode === 'Guided study';
  const identity = guided && subject ? await personalIdentity() : null;
  const progress = identity && subject ? await readSessionProgress(identity.client, identity.user.id, subject.id) : {};
  const choice = guided ? chooseGuidedSession(topics.map(item => item.id), progress) : null;
  const topic = topics.find(item => item.id === query.topic) ?? topics.find(item => item.id === choice?.topicId);
  const status = (id: string) => sessionComplete(progress[id]) ? ' · Completed' : sessionStarted(progress[id]) ? ' · In progress' : '';
  const base = (next: 'guided' | 'free') => `/account/study?mode=${next}${subject ? `&subject=${subject.id}` : ''}`;
  const head = <StudyHead tabs={<SubjectTabs value={subject?.id ?? ''} subjects={data.subjects.map(item => ({ ...item, href: `/account/study?mode=${guided ? 'guided' : 'free'}&subject=${item.id}` }))} />}
    switcher={<StudyModeLinks value={mode} hrefFor={base} />}
    diagnostic={subject && <Link className="text-link" href={`/account/study?subject=${subject.id}&diagnostic=1`}>Take a diagnostic</Link>} />;
  if (subject && query.diagnostic === '1') return <>{head}<StudyColumns main={<PersonalDiagnostic key={subject.id} subject={subject.id} subjectName={subject.name} />}
    aside={<><h2>Diagnostic</h2><div className="card stack"><p className="quiet">Choose topics in {subject.name} to see which to revise first.</p><Link className="button" href={base('free')}>Back to study</Link></div></>} /></>;
  const main = topic && subject
    ? <ResourceStudy key={`${topic.id}-${activity ?? ''}-${guided}`} subject={subject.id} topic={topic.id} initial={activity} guided={guided} subjectName={subject.name} colour={subject.colour} mastery={level(topic.id)} />
    : guided && choice?.reason === 'complete' && subject ? <section className="card stack"><State kind="success">Every session in {subject.name} is complete.</State>
      <p className="quiet">Choose a session below to revise it again, or practise a topic in Free study.</p>
      <div className="row wrap"><Link className="button primary" href={`/account/study?mode=guided&subject=${subject.id}&topic=${topics[0].id}`}>Revise {topics[0].title}</Link><Link className="button" href={base('free')}>Free study</Link></div></section>
    : <section className="card stack"><State>{!subject ? 'Create a subject to start studying.' : !topics.length ? `No topics in ${subject.name} yet. Add materials and analyse them to create study sessions.` : 'Choose a topic to open or generate its notes, flashcards and quizzes.'}</State>
      {subject && <Link className="text-link" href={`/account/subjects?subject=${subject.id}&tab=materials`}>Add or manage learning materials</Link>}</section>;
  const badge = (id: string) => { const view = level(id); return <MasteryBadge state={view?.state ?? 'Unassessed'} mastery={view?.mastery ?? null} />; };
  const aside = guided ? <><h2>Study sessions</h2>
    {subject ? <>
      <p className="quiet">Each session works through a topic’s notes, flashcards and quiz. Sessions follow your topics in order until the study planner can schedule them.</p>
      {topics.map(item => <SessionCard key={item.id} colour={subject.colour} title={item.title} meta={`${subject.name} · ${level(item.id)?.mastery == null ? 'Not assessed' : `${level(item.id)!.state} · ${level(item.id)!.mastery}%`}${status(item.id)}`} detail={item.summary}>
        <Link className="button small" aria-disabled={item.id === topic?.id || undefined} href={`/account/study?mode=guided&subject=${subject.id}&topic=${item.id}`}>{item.id === topic?.id ? 'Session open' : 'Open session'}</Link>
      </SessionCard>)}
      {!topics.length && <p className="quiet">No topics to study yet.</p>}
    </> : <State>No personal subjects yet.</State>}
    <Link className="text-link" href="/account/subjects">Manage subjects</Link></>
    : <><h2>Topics</h2>
      {subject ? <TopicList empty="No topics yet." items={topics.map(item => ({ id: item.id, title: item.title, current: item.id === topic?.id,
        href: `/account/study?mode=free&subject=${subject.id}&topic=${item.id}`, badge: badge(item.id) }))} /> : <State>No personal subjects yet.</State>}
      <Link className="text-link" href="/account/subjects">Manage subjects</Link></>;
  return <>{head}<StudyColumns main={main} aside={aside} /></>;
}
