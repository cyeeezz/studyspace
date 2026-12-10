import Link from 'next/link';
import { signOut } from '@/app/auth/actions';
import { requireAccount } from '@/lib/account-identity';

export default async function PersonalWorkspace({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const { user } = await requireAccount();
  const { notice } = await searchParams;
  return <div className="narrow account-narrow stack">
    <div className="page-head"><h1>Personal workspace</h1><p>Signed in as {user.email}</p></div>
    <section className="card stack">
      <h2>Your workspace is empty</h2>
      <p>Profiles, study preferences and saved subjects will be available in the next milestone.</p>
      <Link href="/account/onboarding" className="button primary">Personal setup</Link>
      <form action={signOut}><button className="button" type="submit">Sign out</button></form>
      {notice === 'logout' && <p role="alert">We couldn’t sign you out. Please try again.</p>}
    </section>
  </div>;
}
