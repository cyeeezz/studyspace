import { cache } from 'react';
import { requireAccount } from './account-identity';
import { readMastery } from './mastery/server';
import { ensurePlan } from './planner/server';
import {
  defaultPreferences, defaultProfile, type Exam, type PersonalEdge, type PersonalSubject,
  type PersonalTopic, type Preferences, type Profile, type WorkspaceData,
} from './personal-workspace';

// React cache is scoped to this server request. All queries use the verified user's client.
export const personalIdentity = cache(requireAccount);
export const readPersonalProfile = cache(async () => {
  const { client, user } = await personalIdentity();
  return client.from('profiles').select('display_name,timezone,appearance,onboarding_step')
    .eq('owner_id', user.id).maybeSingle<Profile>();
});

// Topic mastery computed from the user's own marked answers (read-only; see src/lib/mastery).
export const readPersonalMastery = cache(async () => {
  const { client, user } = await personalIdentity();
  return readMastery(client, user.id);
});

export const readWorkspace = cache(async (): Promise<WorkspaceData | null> => {
  const { client, user } = await personalIdentity();
  const [profile, preferences, subjects, exams, topics, edges] = await Promise.all([
    readPersonalProfile(),
    client.from('study_preferences').select('weekday_minutes,weekly_limit,session_minutes').eq('owner_id', user.id).maybeSingle<Preferences>(),
    client.from('subjects').select('id,name,colour').eq('owner_id', user.id).is('archived_at', null).order('created_at').returns<PersonalSubject[]>(),
    client.from('exams').select('id,subject_id,title,exam_date,reminder_date').eq('owner_id', user.id).order('exam_date').returns<Exam[]>(),
    client.from('topics').select('id,subject_id,title,summary,objectives,parent_id,difficulty,position_x,position_y').eq('owner_id', user.id).order('created_at').returns<PersonalTopic[]>(),
    client.from('topic_edges').select('id,subject_id,source_id,target_id,kind').eq('owner_id', user.id).returns<PersonalEdge[]>(),
  ]);
  if (profile.error || preferences.error || subjects.error || exams.error || topics.error || edges.error) return null;
  const active = new Set(subjects.data.map(subject => subject.id));
  return {
    profile: profile.data ?? defaultProfile,
    preferences: preferences.data ?? defaultPreferences,
    hasPreferences: preferences.data !== null,
    subjects: subjects.data,
    exams: exams.data.filter(exam => active.has(exam.subject_id)),
    topics: topics.data.filter(topic => active.has(topic.subject_id)),
    edges: edges.data.filter(edge => active.has(edge.subject_id)),
  };
});

// The student's study plan, shared by Home, Calendar and Guided Study within one request. It is regenerated only
// when the planning inputs change (see src/lib/planner/server.ts).
export const readPersonalPlan = cache(async () => {
  const [{ client, user }, data, mastery] = await Promise.all([personalIdentity(), readWorkspace(), readPersonalMastery()]);
  return data ? ensurePlan(client, user.id, data, mastery) : null;
});
