import Link from 'next/link';
import { requireAccount } from '@/lib/account-identity';

export default async function PersonalSetup() {
  await requireAccount();
  return <div className="narrow account-narrow stack">
    <div className="page-head"><h1>Personal setup</h1></div>
    <section className="card stack">
      <p>Personal onboarding will open once profile, preference and subject storage is available. Your demo progress stays in the demo.</p>
      <Link className="button" href="/account">Back to personal workspace</Link>
    </section>
  </div>;
}
