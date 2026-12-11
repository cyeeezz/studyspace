'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import { submitAuth } from '@/app/auth/actions';
import type { AuthActionState, AuthMode } from '@/lib/account-auth';

const labels = { register: 'Create account', login: 'Sign in', forgot: 'Send reset link', reset: 'Save password' };
const initial: AuthActionState = {};

export function AuthForm({ mode, available, next }: { mode: AuthMode; available: boolean; next?: string }) {
  const [result, submit, pending] = useActionState(submitAuth.bind(null, mode), initial);
  const [visible, setVisible] = useState(false);
  const [address, setAddress] = useState('');
  const [invalidEmail, setInvalidEmail] = useState(false);
  const inFlight = useRef(false);
  useEffect(() => { if (!pending) inFlight.current = false; }, [pending, result]);
  const confirmation = mode === 'register' || mode === 'reset';
  return <form action={submit} className="auth-form" aria-busy={pending} onSubmit={event => {
    if (!available || inFlight.current) {
      event.preventDefault();
      return;
    }
    inFlight.current = true;
  }}>
    {mode !== 'reset' && <label>Email address<input name="email" type="email" autoComplete="email" required maxLength={254} value={address} aria-invalid={invalidEmail || undefined} aria-describedby={invalidEmail ? 'invalid-auth-email' : undefined}
      onInvalid={() => setInvalidEmail(true)} onChange={event => { setAddress(event.target.value); setInvalidEmail(false); }} /></label>}
    {mode !== 'forgot' && <>
      <label>Password<input name="password" type={visible ? 'text' : 'password'} autoComplete={confirmation ? 'new-password' : 'current-password'} required minLength={confirmation ? 8 : undefined} maxLength={confirmation ? 72 : 1024} /></label>
      {confirmation && <label>Confirm password<input name="confirmPassword" type={visible ? 'text' : 'password'} autoComplete="new-password" required minLength={8} maxLength={72} /></label>}
      <button type="button" className="text-link auth-password-toggle" aria-pressed={visible} onClick={() => setVisible(previous => !previous)}>{visible ? 'Hide password' : 'Show password'}</button>
      {confirmation && <small>Use at least 8 characters.</small>}
    </>}
    {invalidEmail && <p id="invalid-auth-email" role="alert" className="auth-feedback auth-error">Enter a valid email address and check for typos.</p>}
    {result.error && !invalidEmail && <p role="alert" className="auth-feedback auth-error">{result.error}</p>}
    {result.message && <p role="status" className="auth-feedback auth-success">{result.message}</p>}
    {mode === 'login' && next && <input type="hidden" name="next" value={next} />}
    <button className="button entry-primary" type="submit" disabled={!available || pending}>{pending ? 'Submitting…' : labels[mode]}</button>
  </form>;
}
