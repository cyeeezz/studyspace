import { colours } from '@/lib/demo';
import { appearances, type Exam, type PersonalSubject, type PersonalTopic, type Profile } from '@/lib/personal-workspace';
import { savePersonal } from '@/app/personal/actions';
import { PersonalForm } from './form';

export function ProfileFields({ profile }: { profile: Profile }) {
  return <PersonalForm action={savePersonal.bind(null, 'profile', {})} label="Save profile">
    <label>Display name<input name="display_name" required maxLength={80} defaultValue={profile.display_name} /></label>
    <label>Time zone<input name="timezone" required maxLength={80} placeholder="Europe/London" defaultValue={profile.timezone} /></label>
    <label>Appearance<select name="appearance" defaultValue={profile.appearance}>{appearances.map(item => <option key={item} value={item}>{item[0].toUpperCase() + item.slice(1)}</option>)}</select></label>
  </PersonalForm>;
}

export function SubjectFields({ subject }: { subject?: PersonalSubject }) {
  return <PersonalForm action={savePersonal.bind(null, 'subject', { id: subject?.id })} label={subject ? 'Save subject' : 'Create subject'}>
    <label>Subject name<input name="name" required maxLength={80} defaultValue={subject?.name} /></label>
    <label>Subject colour<select name="colour" defaultValue={subject?.colour ?? 'blue'}>{colours.map(colour => <option key={colour} value={colour}>{colour[0].toUpperCase() + colour.slice(1)}</option>)}</select></label>
  </PersonalForm>;
}

export function ExamFields({ subject, exam, setup }: { subject: string; exam?: Exam; setup?: boolean }) {
  return <PersonalForm action={savePersonal.bind(null, 'exam', { subject, id: exam?.id, step: setup ? 3 : undefined })} label={exam ? 'Save exam' : 'Add exam'} resetOnSave={!exam}>
    <label>Exam title<input name="title" required maxLength={100} defaultValue={exam?.title} /></label>
    <div className="personal-fields"><label>Exam date<input name="exam_date" type="date" required defaultValue={exam?.exam_date} /></label>
    {setup ? <input type="hidden" name="reminder_date" value="" /> : <label>Reminder date (optional)<input name="reminder_date" type="date" defaultValue={exam?.reminder_date ?? ''} /></label>}</div>
  </PersonalForm>;
}

export function TopicFields({ subject, topic, topics }: { subject: string; topic?: PersonalTopic; topics: PersonalTopic[] }) {
  return <PersonalForm action={savePersonal.bind(null, 'topic', { subject, id: topic?.id })} label={topic ? 'Save topic' : 'Add topic'}>
    <label>Topic title<input name="title" required maxLength={80} defaultValue={topic?.title} /></label>
    <label>Summary (optional)<textarea name="summary" maxLength={2000} defaultValue={topic?.summary} /></label>
    <label>Learning objectives (optional)<textarea name="objectives" maxLength={2000} defaultValue={topic?.objectives} /></label>
    <div className="personal-fields"><label>Difficulty<select name="difficulty" defaultValue={topic?.difficulty ?? ''}><option value="">Unrated</option>{[1, 2, 3, 4, 5].map(value => <option key={value}>{value}</option>)}</select></label>
    <label>Parent topic<select name="parent_id" defaultValue={topic?.parent_id ?? ''}><option value="">None</option>{topics.filter(item => item.id !== topic?.id).map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label></div>
  </PersonalForm>;
}

export function ConfirmChange({ operation, id, subject, label }: { operation: 'archive' | 'remove-exam' | 'remove-topic' | 'remove-relationship'; id: string; subject?: string; label: string }) {
  return <details className="personal-edit"><summary>{label}</summary>
    <PersonalForm action={savePersonal.bind(null, operation, { id, subject })} label={label} danger>
      <label className="personal-confirm"><input type="checkbox" name="confirm" required /> Confirm this change</label>
    </PersonalForm>
  </details>;
}
