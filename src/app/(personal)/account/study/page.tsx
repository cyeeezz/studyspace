import Link from 'next/link';
import type { ComponentProps } from 'react';
import { personalIdentity, readPersonalMastery, readPersonalPlan, readWorkspace } from '@/lib/personal-data';
import { PlannedResourceStudy } from '@/components/personal/planned-study';
import { SkipSession } from '@/components/personal/plan-controls';
import { nextSession, type SessionView } from '@/lib/planner/engine';
import { activityNames, sessionHref, statusLabel } from '@/lib/planner/view';
import { format, fromKey } from '@/lib/demo';
import { chooseGuidedSession, sessionComplete, sessionStarted } from '@/lib/study/guided-session';
import { readSessionProgress } from '@/lib/study/server';
import { State } from '@/components/ui';
import { WorkspaceUnavailable } from '@/components/personal/workspace';
import { ResourceStudy } from '@/components/personal/resource-study';
import { CombinedStudy } from '@/components/personal/combined-study';
import { CombineTopics } from '@/components/combine-topics';
import { combinedTopics } from '@/lib/study/combined';
import { PersonalDiagnostic } from '@/components/personal/assessments';
import { SubjectTabs } from '@/components/subject-tabs';
import { MasteryBadge } from '@/components/mastery-view';
import { SessionCard, StudyColumns, StudyHead, StudyModeLinks, TopicList, type StudyMode } from '@/components/study-layout';

// Same layout as the demo Study page, using the student's own subjects, topics and saved resources.
// Guided study follows the saved study plan (the same plan as Home and Calendar): it resumes an unfinished scheduled
// session, otherwise opens the next one. Opening a session only reads saved resources. A diagnostic is optional.
// Before the plan migration is applied, the interim topic-order default (chooseGuidedSession) is used instead.
export default async function PersonalStudy({ searchParams }: { searchParams: Promise<{ subject?: string; topic?: string; topics?: string; activity?: string; diagnostic?: string; mode?: string; session?: string }> }) {
  const [data, query, mastery, plan] = await Promise.all([readWorkspace(), searchParams, readPersonalMastery(), readPersonalPlan()]);
  const level = (id: string) => mastery?.topics[id] ? { state: mastery.topics[id].state, mastery: mastery.topics[id].mastery, confidence: mastery.topics[id].confidence } : undefined;
  if (!data) return <WorkspaceUnavailable />;
  const subject = data.subjects.find(item => item.id === query.subject) ?? data.subjects[0];
  const topics = data.topics.filter(item => item.subject_id === subject?.id);
  const activity = query.activity === 'flashcards' || query.activity === 'quiz' || query.activity === 'notes' ? query.activity : undefined;
  const mode: StudyMode = query.mode === 'guided' || query.session ? 'Guided study' : query.mode === 'free' ? 'Free study' : query.subject || query.topic || query.topics ? 'Free study' : 'Guided study';
  const guided = mode === 'Guided study';
  if (guided && plan?.available && query.diagnostic !== '1') return <PlannedGuided data={data} plan={plan} query={query} level={level} />;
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
    aside={<><h2>Diagnostic</h2><div className="card stack"><p className="quiet">Optional. A diagnostic shows where to start in {subject.name}; your study plan uses the results.</p><Link className="button" href={base('free')}>Back to study</Link></div></>} /></>;
  // Combined Free study: two or more of the subject's topics studied together (?topics=a,b).
  const combined = !guided ? combinedTopics(query.topics, topics) : [];
  const main = combined.length && subject
    ? <CombinedStudy key={`${combined.map(item => item.id).join(',')}-${activity ?? ''}`} subject={subject.id} topics={combined.map(item => ({ id: item.id, title: item.title }))} initial={activity} subjectName={subject.name} colour={subject.colour} />
    : topic && subject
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
      {subject ? <TopicList empty="No topics yet." items={topics.map(item => ({ id: item.id, title: item.title, current: combined.length ? combined.some(entry => entry.id === item.id) : item.id === topic?.id,
        href: `/account/study?mode=free&subject=${subject.id}&topic=${item.id}`, badge: badge(item.id) }))} /> : <State>No personal subjects yet.</State>}
      {subject && <CombineTopics key={`${subject.id}-${combined.map(item => item.id).join(',')}`} topics={topics.map(item => ({ id: item.id, title: item.title }))}
        selected={combined.map(item => item.id)} href={`/account/study?mode=free&subject=${subject.id}`} />}
      <Link className="text-link" href="/account/subjects">Manage subjects</Link></>;
  return <>{head}<StudyColumns main={main} aside={aside} /></>;
}

type Level = (id: string) => ComponentProps<typeof ResourceStudy>['mastery'];

// Guided study from the plan. "All subjects" follows the cross-subject plan; a subject tab shows that subject's
// sessions. Sessions are listed for today and the coming days; skipped sessions are left out.
function PlannedGuided({ data, plan, query, level }: {
  data: NonNullable<Awaited<ReturnType<typeof readWorkspace>>>; plan: NonNullable<Awaited<ReturnType<typeof readPersonalPlan>>>;
  query: { subject?: string; session?: string; activity?: string }; level: Level;
}) {
  const today = plan.today;
  const filter = data.subjects.find(item => item.id === query.subject)?.id;
  const visible = plan.sessions.filter(item => item.status !== 'skipped' && (!filter || item.subjectId === filter) && (item.date >= today || item.status === 'in_progress'));
  const session = plan.sessions.find(item => item.id === query.session) ?? nextSession(plan.sessions, today, filter);
  const subject = session ? data.subjects.find(item => item.id === session.subjectId) : data.subjects.find(item => item.id === filter) ?? data.subjects[0];
  const title = (id: string) => data.topics.find(topic => topic.id === id)?.title ?? 'Removed topic';
  const after = session && nextSession(plan.sessions.filter(item => item.id !== session.id && item.status !== 'completed'), today, filter);
  const activity = query.activity === 'flashcards' || query.activity === 'quiz' || query.activity === 'notes' ? query.activity : undefined;
  const dayLabel = (date: string) => date === today ? 'Today' : date < today ? format(fromKey(date), { day: 'numeric', month: 'short' }) : format(fromKey(date), { weekday: 'short', day: 'numeric', month: 'short' });
  const tabs = <SubjectTabs value={filter ?? 'all'} subjects={[{ id: 'all', name: 'All subjects', colour: 'peach' as const, href: '/account/study?mode=guided' },
    ...data.subjects.map(item => ({ ...item, href: `/account/study?mode=guided&subject=${item.id}` }))]} />;
  const head = <StudyHead tabs={tabs} switcher={<StudyModeLinks value="Guided study" hrefFor={next => next === 'free' ? `/account/study?mode=free${subject ? `&subject=${subject.id}` : ''}` : `/account/study?mode=guided${filter ? `&subject=${filter}` : ''}`} />}
    diagnostic={subject && <Link className="text-link" href={`/account/study?subject=${subject.id}&diagnostic=1`}>Take a diagnostic</Link>} />;
  const main = session && subject
    ? <PlannedResourceStudy key={`${session.id}-${activity ?? ''}`} subject={subject.id} topic={session.topicId} initial={activity} guided subjectName={subject.name} colour={subject.colour} mastery={level(session.topicId)}
        plan={{ assigned: session.activities, done: session.done, minutes: session.minutes, nextHref: after ? sessionHref(after) : `/account/study?mode=guided${filter ? `&subject=${filter}` : ''}`, freeHref: `/account/study?mode=free&subject=${subject.id}&topic=${session.topicId}` }} />
    : <section className="card stack"><State kind={plan.sessions.some(item => item.date === today && item.status === 'completed') ? 'success' : 'empty'}>{
        !data.subjects.length ? 'Create a subject to start studying.'
        : plan.sessions.some(item => item.date === today && item.status === 'completed') ? 'Today’s plan is complete. Well done.'
        : 'No study sessions are planned for the coming week.'}</State>
      <p className="quiet">{plan.warnings[0] ?? 'Free study is always available for any topic.'}</p>
      <div className="row wrap"><Link className="button" href={`/account/study?mode=free${subject ? `&subject=${subject.id}` : ''}`}>Free study</Link><Link className="text-link" href="/account/profile">Study routine</Link></div></section>;
  const groups: [string, SessionView[]][] = [['Today', visible.filter(item => item.date <= today)], ['Coming up', visible.filter(item => item.date > today)]];
  const aside = <><h2>Study sessions</h2>
    {groups.map(([label, items]) => items.length > 0 && <div className="stack" key={label}><h3 className="quiet">{label}</h3>{items.map(item => {
      const owner = data.subjects.find(entry => entry.id === item.subjectId);
      return owner && <SessionCard key={item.id} colour={owner.colour} title={title(item.topicId)}
        meta={`${owner.name} · ${dayLabel(item.date)} · ${item.minutes} min · ${item.activities.map(name => activityNames[name]).join(', ')} · ${statusLabel(item)}`} detail={[item.reason, item.detail].filter(Boolean).join(' ')}>
        <div className="row wrap"><Link className="button small" aria-disabled={item.id === session?.id || undefined} href={sessionHref(item)}>{item.id === session?.id ? 'Session open' : item.status === 'completed' ? 'Review session' : 'Open session'}</Link>
          {item.status === 'planned' && <SkipSession id={item.id} />}</div>
      </SessionCard>;
    })}</div>)}
    {!visible.length && <p className="quiet">No sessions planned{filter ? ' for this subject' : ''} in the coming week.</p>}
    <Link className="text-link" href="/account/calendar">Open calendar</Link></>;
  return <>{head}<StudyColumns main={main} aside={aside} /></>;
}
