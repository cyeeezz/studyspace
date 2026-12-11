import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { returnPathHeader, safeReturnPath } from './account-auth';
import { createServerSupabase } from './supabase/server';

export async function requireAccount() {
  const client = await createServerSupabase();
  if (!client) redirect('/login?notice=unavailable');
  const { data, error } = await client.auth.getUser();
  if (!data.user) {
    if (error && ((!error.status && error.name !== 'AuthSessionMissingError') || (error.status ?? 0) >= 500)) {
      redirect('/login?notice=connection');
    }
    const next = safeReturnPath((await headers()).get(returnPathHeader));
    redirect(`/login?notice=required${next && next !== '/account' ? `&next=${encodeURIComponent(next)}` : ''}`);
  }
  return { client, user: data.user };
}
