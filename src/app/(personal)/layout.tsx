import { Shell } from '@/components/shell';
import { AccountAppearance } from '@/components/account/account-appearance';
import { readPersonalProfile } from '@/lib/personal-data';
import './personal.css';

export const dynamic = 'force-dynamic';

export default async function PersonalLayout({ children }: { children: React.ReactNode }) {
  const { data } = await readPersonalProfile();
  return <AccountAppearance personal appearance={data?.appearance}><Shell personal>{children}</Shell></AccountAppearance>;
}
