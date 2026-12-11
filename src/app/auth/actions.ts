'use server';

import { cookies } from 'next/headers';
import { redirect, RedirectType } from 'next/navigation';
import { authError, authModes, authOrigin, readAuthInput, recoveryCookie, safeReturnPath, type AuthActionState, type AuthMode } from '@/lib/account-auth';
import { requireAccount } from '@/lib/account-identity';
import { createServerSupabase } from '@/lib/supabase/server';

const unavailable = 'Accounts are unavailable on this instance. You can still explore the demo.';
const registrationSent = 'If registration can be completed for this address, check your email for a confirmation link and open it in this browser.';
const recoverySent = 'If an account exists for this address, check your email for a password reset link and open it in this browser.';

export async function submitAuth(mode: AuthMode, _previous: AuthActionState, form: FormData): Promise<AuthActionState> {
  if (!authModes.includes(mode)) return { error: 'This account action is unavailable.' };
  const parsed = readAuthInput(mode, form);
  if (!parsed.input) return { error: parsed.error };
  const origin = authOrigin();
  const client = await createServerSupabase();
  if (!client || !origin) return { error: unavailable };
  const { email, password } = parsed.input;
  const callback = new URL('/auth/confirm', origin).href;

  if (mode === 'register') {
    const { error } = await client.auth.signUp({ email, password, options: { emailRedirectTo: callback } });
    if (error && error.code !== 'user_already_exists') return { error: authError(error, mode) };
    return { message: registrationSent };
  }
  if (mode === 'forgot') {
    const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: callback });
    if (error && error.code !== 'user_not_found') return { error: authError(error, mode) };
    return { message: recoverySent };
  }
  if (mode === 'reset') {
    const { user } = await requireAccount();
    const jar = await cookies();
    if (jar.get(recoveryCookie)?.value !== user.id) return { error: 'Open a fresh password reset link from your email.' };
    const { error } = await client.auth.updateUser({ password });
    if (error) return { error: authError(error, mode) };
    jar.delete(recoveryCookie);
    redirect('/account', RedirectType.replace);
  }
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) return { error: authError(error, mode) };
  (await cookies()).delete(recoveryCookie);
  redirect(safeReturnPath(form.get('next')) ?? '/account', RedirectType.replace);
}

export async function signOut(): Promise<void> {
  const { client } = await requireAccount();
  const { error } = await client.auth.signOut({ scope: 'local' });
  if (error) redirect('/account?notice=logout');
  (await cookies()).delete(recoveryCookie);
  redirect('/welcome?signedOut=1', RedirectType.replace);
}
