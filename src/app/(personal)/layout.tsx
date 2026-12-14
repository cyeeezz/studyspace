import { Shell } from '@/components/shell';
import { AccountAppearance } from '@/components/account/account-appearance';
import { personalIdentity, readPersonalProfile } from '@/lib/personal-data';
import { initialsFor } from '@/lib/initials';
import './personal.css';

export const dynamic = 'force-dynamic';

export default async function PersonalLayout({ children }: { children: React.ReactNode }) {
  const [{ data }, { user }] = await Promise.all([readPersonalProfile(), personalIdentity()]);
  return <AccountAppearance personal appearance={data?.appearance}><Shell personal tourAccount={data?.onboarding_step === 8 ? user.id : undefined} initials={initialsFor(data?.display_name, user.email)}>{children}</Shell></AccountAppearance>;
}
