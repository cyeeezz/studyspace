import { signOut } from '@/app/auth/actions';
import { personalIdentity, readWorkspace } from '@/lib/personal-data';
import { ProfileFields } from '@/components/personal/fields';
import { StudyRoutine } from '@/components/personal/routine';
import { WorkspaceUnavailable } from '@/components/personal/workspace';
import { PreferenceSummary, ProfileIdentity } from '@/components/preference-summary';
import { setupHref } from '@/lib/study-routine';
import { State } from '@/components/ui';

export default async function PersonalProfile() {
  const [data, { user }] = await Promise.all([readWorkspace(), personalIdentity()]);
  if (!data) return <WorkspaceUnavailable />;
  return <>
    <div className="page-head"><h1>Profile</h1><p>Review your study activity and preferences.</p></div>
    <ProfileIdentity name={data.profile.display_name || 'Personal account'} caption={user.email ?? 'Signed in'} />
    <div className="dashboard page-gap">
      <section className="card stack"><h2>Study activity</h2><State>Learning statistics will appear once personal study activities can be recorded.</State></section>
      <aside className="stack">
        <PreferenceSummary routine={data.hasPreferences ? data.preferences : null} appearance={data.profile.appearance.replace(/^./, value => value.toUpperCase())}
          timezone={data.profile.timezone} setup={setupHref(1, true)} routineEditor={<StudyRoutine preferences={data.preferences} saved={data.hasPreferences} />}
          accountEditor={<ProfileFields profile={data.profile} />} />
        <form action={signOut}><button className="button">Sign out</button></form>
      </aside>
    </div>
  </>;
}
