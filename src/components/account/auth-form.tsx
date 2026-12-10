'use client';

import { useActionState, useState } from 'react';
import { submitAuth } from '@/app/auth/actions';
import type { AuthActionState, AuthMode } from '@/lib/account-auth';

const labels = { register: 'Create account', login: 'Sign in', forgot: 'Send reset link', reset: 'Save password' };
const initial: AuthActionState = {};

export function AuthForm({ mode, available }: { mode: AuthMode; available: boolean }) {
  const [result, submit, pending] = useActionState(submitAuth.bind(null, mode), initial);
  const [visible, setVisible] = useState(false);
  const [address, setAddress] = useState('');
  const confirmation = mode === 'register' || mode === 'reset';
  return <form action={submit} className="auth-form" aria-busy={pending}>
    {mode !== 'reset' && <label>Email address<input name="email" type="email" autoComplete="email" required maxLength={254} value={address} onChange={event => setAddress(event.target.value)} /></label>}
    {mode !== 'forgot' && <>
      <label>Password<input name="password" type={visible ? 'text' : 'password'} autoComplete={confirmation ? 'new-password' : 'current-password'} required minLength={confirmation ? 8 : undefined} maxLength={confirmation ? 72 : 1024} /></label>
      {confirmation && <label>Confirm password<input name="confirmPassword" type={visible ? 'text' : 'password'} autoComplete="new-password" required minLength={8} maxLength={72} /></label>}
      <button type="button" className="text-link auth-password-toggle" aria-pressed={visible} onClick={() => setVisible(previous => !previous)}>{visible ? 'Hide password' : 'Show password'}</button>
      {confirmation && <small>Use at least 8 characters.</small>}
    </>}
    {result.error && <p role="alert" className="auth-feedback auth-error">{result.error}</p>}
    {result.message && <p role="status" className="auth-feedback auth-success">{result.message}</p>}
    <button className="button entry-primary" type="submit" disabled={!available || pending}>{pending ? 'Submitting…' : labels[mode]}</button>
  </form>;
}
