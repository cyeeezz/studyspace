import { redirect } from 'next/navigation';
import { createServerSupabase } from './supabase/server';

export async function requireAccount() {
  const client = await createServerSupabase();
  if (!client) redirect('/login?notice=unavailable');
  const { data, error } = await client.auth.getUser();
  if (!data.user) {
    if (error && ((!error.status && error.name !== 'AuthSessionMissingError') || (error.status ?? 0) >= 500)) {
      redirect('/login?notice=connection');
    }
    redirect('/login?notice=required');
  }
  return { client, user: data.user };
}
