import { redirect } from 'next/navigation';
import { Welcome } from '@/components/account/welcome';
import { createServerSupabase } from '@/lib/supabase/server';

export default async function EntryPage() {
  const supabase = await createServerSupabase();
  if (supabase) {
    const { data: { user } } = await supabase.auth.getUser();
    if (user) redirect('/account');
  }

  return <Welcome />;
}
