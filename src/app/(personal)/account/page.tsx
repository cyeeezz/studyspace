import Link from 'next/link';
import { signOut } from '@/app/auth/actions';
import { State, SubjectIcon } from '@/components/ui';
import { examLabel, WorkspaceUnavailable } from '@/components/personal/workspace';
import { personalIdentity, readPersonalMastery, readWorkspace } from '@/lib/personal-data';
import { MasterySummary } from '@/components/mastery-view';
import { workspaceDate } from '@/lib/personal-workspace';

export default async function PersonalHome({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const [{ user }, data, { notice }, mastery] = await Promise.all([personalIdentity(), readWorkspace(), searchParams, readPersonalMastery()]);
  const today = data && workspaceDate(data.profile.timezone);
  const upcoming = data?.exams.filter(exam => today && exam.exam_date >= today) ?? [];
  return <>
    <div className="page-head"><h1>{data?.profile.display_name ? `Hello, ${data.profile.display_name}` : 'Personal workspace'}</h1><p>Signed in as {user.email}</p></div>
    {data ? <div className="dashboard">
      <section className="card stack"><h2>Study schedule</h2><State>No study sessions scheduled. Planning will be available in a later milestone.</State>
        {data.profile.onboarding_step < 8 && <Link className="button primary" href="/account/onboarding">Personal setup</Link>}
        <h2>Subjects</h2>
        {data.subjects.length ? <ul className="stack personal-list">{data.subjects.map(subject => <li key={subject.id} className="row"><SubjectIcon subject={subject} /><Link className="text-link" href={`/account/subjects?subject=${subject.id}`}>{subject.name}</Link> <small className="quiet">{mastery?.subjects[subject.id]?.label ?? 'Not assessed'}</small></li>)}</ul> : <State>Your workspace is empty. Create a subject to get started.</State>}
        <Link className="button" href="/account/subjects">Manage subjects</Link>
        {data.subjects.length > 0 && <MasterySummary subjects={[]} topics={Object.values(mastery?.topics ?? {}).filter(topic => data.subjects.some(subject => subject.id === topic.subjectId))}
          topicHref={(subject, topic) => `/account/study?mode=free&subject=${subject}&topic=${topic}&activity=quiz`} />}
      </section>
      <aside className="card stack"><h2>Upcoming exams</h2>
        {upcoming.length ? <ul className="stack personal-list">{upcoming.map(exam => <li key={exam.id} className="reading"><strong>{exam.title}</strong><p>{data.subjects.find(subject => subject.id === exam.subject_id)?.name} · {examLabel(exam.exam_date)}</p></li>)}</ul> : <State>No upcoming exams.</State>}
        <Link className="text-link" href="/account/calendar">Open calendar</Link>
      </aside>
    </div> : <WorkspaceUnavailable showTitle={false} />}
    <form className="page-gap" action={signOut}><button className="button" type="submit">Sign out</button></form>
    {notice === 'logout' && <p role="alert">We couldn’t sign you out. Please try again.</p>}
  </>;
}
