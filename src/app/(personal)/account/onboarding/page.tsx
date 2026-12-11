import Link from 'next/link';
import { BookOpen } from 'lucide-react';
import { PersonalMaterials } from '@/components/personal/materials';
import { ExamFields } from '@/components/personal/fields';
import { SetupFrame } from '@/components/setup-frame';
import { PersonalForm } from '@/components/personal/form';
import { StudyRoutine } from '@/components/personal/routine';
import { AboutFields, FirstSubjectFields, ManualTopicFields } from '@/components/personal/setup-fields';
import { examLabel, WorkspaceUnavailable } from '@/components/personal/workspace';
import { savePersonal } from '@/app/personal/actions';
import { personalIdentity, readWorkspace } from '@/lib/personal-data';
import { durationLabel, routineSummary, selectedSetupStage, setupHref } from '@/lib/study-routine';


export default async function PersonalSetup({ searchParams }: { searchParams: Promise<{ stage?: string; review?: string }> }) {
  const [{ user }, data, query] = await Promise.all([personalIdentity(), readWorkspace(), searchParams]);
  if (!data) return <WorkspaceUnavailable />;
  const complete = data.profile.onboarding_step === 8;
  const review = query.review === '1';
  const stage = selectedSetupStage(review ? 8 : data.profile.onboarding_step, query.stage ?? (review ? '1' : undefined));
  const href = (next: number) => setupHref(next, review);
  const subject = data.subjects[0];
  const exams = data.exams.filter(exam => exam.subject_id === subject?.id);
  const topics = data.topics.filter(topic => topic.subject_id === subject?.id);
  const routine = routineSummary(data.preferences.weekday_minutes, data.preferences.weekly_limit);
  const suggestion = user.email?.split('@')[0]?.split(/[._+-]/)[0]?.slice(0, 80) ?? '';
  return <SetupFrame stage={stage} exit="/account" review={review}>
      {stage === 1 && <AboutFields profile={data.profile} suggestion={suggestion} review={review} />}
      {stage === 2 && <StudyRoutine preferences={data.preferences} saved={data.hasPreferences} setup review={review} />}
      {stage === 3 && review && <>
        {data.subjects.length ? <ul className="stack personal-list">{data.subjects.map(item => <li className="reading" key={item.id}>
          <Link className="text-link" href={`/account/subjects?subject=${item.id}`}>{item.name}</Link>
          {data.exams.filter(exam => exam.subject_id === item.id).map(exam => <p key={exam.id}>{exam.title} · {examLabel(exam.exam_date)}</p>)}
          {data.topics.filter(topic => topic.subject_id === item.id).map(topic => <small className="block" key={topic.id}>{topic.title}</small>)}
        </li>)}</ul> : <p>No subjects saved yet.</p>}
        <div className="setup-actions"><Link className="button" href={href(2)}>Back</Link><Link className="button primary" href={href(4)}>Continue</Link></div>
      </>}
      {stage === 3 && !review && <>
        {subject ? <div className={`reading row setup-subject-preview tone-${subject.colour}`}><span className="subject-icon"><BookOpen size={18} aria-hidden="true" /></span><strong>{subject.name}</strong><Link className="text-link" href={`/account/subjects?subject=${subject.id}`}>Manage</Link></div> : <FirstSubjectFields />}
        {subject && <>
          <PersonalMaterials subject={subject.id} name={subject.name} compact />
          <p className="quiet">You can analyse your notes later from your subject’s Materials section.</p>
          <details className="personal-edit setup-optional"><summary>Add an upcoming exam</summary>
            <ExamFields subject={subject.id} setup />
            {exams.length > 0 && <ul className="setup-saved">{exams.map(exam => <li key={exam.id}>{exam.title} · {examLabel(exam.exam_date)}</li>)}</ul>}
          </details>
          <details className="personal-edit setup-optional"><summary>Add a topic manually</summary>
            <ManualTopicFields subject={subject.id} />
            {topics.length > 0 && <ul className="setup-saved">{topics.map(topic => <li key={topic.id}>{topic.title}</li>)}</ul>}
          </details>
        </>}
        <PersonalForm action={savePersonal.bind(null, 'advance', { step: 3 })} label={subject ? 'Continue' : 'Skip for now'} backHref={subject ? "/account/onboarding?stage=2" : undefined} secondary={!subject} />
      </>}
      {stage === 4 && <>
        <dl className="setup-review">
          <div><dt>About you</dt><dd>{data.profile.display_name || 'Name not saved'}<Link href={href(1)} className="text-link">Edit profile</Link></dd></div>
          <div><dt>Study routine</dt><dd>{data.hasPreferences ? <>{durationLabel(routine.effective)} available weekly · {durationLabel(data.preferences.session_minutes)} preferred sessions</> : 'Routine not saved'}<Link href={href(2)} className="text-link">Edit routine</Link></dd></div>
          <div><dt>Subjects and exams</dt><dd>{data.subjects.length ? <ul className="setup-saved">{data.subjects.map(item => <li key={item.id}>{item.name}{data.exams.filter(exam => exam.subject_id === item.id).map(exam => <small key={exam.id}>{exam.title} · {examLabel(exam.exam_date)}</small>)}</li>)}</ul> : 'No subjects yet'}<Link href={href(3)} className="text-link">{review ? 'Review subjects' : 'Edit subjects'}</Link></dd></div>
        </dl>
        {complete || review ? <div className="setup-actions"><Link className="button" href={href(3)}>Back</Link><Link className="button primary" href="/account">{review ? 'Return to workspace' : 'Enter Studyspace'}</Link></div>
          : <PersonalForm action={savePersonal.bind(null, 'advance', { step: 4 })} label="Enter Studyspace" backHref="/account/onboarding?stage=3" />}
      </>}
  </SetupFrame>;
}
