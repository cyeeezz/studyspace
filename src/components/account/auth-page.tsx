import Link from 'next/link';
import { ArrowLeft, KeyRound, LogIn, Mail, UserRoundPlus } from 'lucide-react';
import { authOrigin, type AuthMode } from '@/lib/account-auth';
import { supabaseConfig } from '@/lib/supabase/config';
import { AuthForm } from './auth-form';

const copy = {
  register: { title: 'Create account', description: 'Start with a fresh personal workspace.', link: '/login', linkText: 'Already have an account? Sign in' },
  login: { title: 'Sign in', description: 'Continue to your personal workspace.', link: '/register', linkText: 'New to Studyspace? Create account' },
  forgot: { title: 'Reset your password', description: 'Enter your email address to request a reset link.', link: '/login', linkText: 'Back to sign in' },
  reset: { title: 'Choose a new password', description: 'Enter and confirm your new password.', link: '/forgot-password', linkText: 'Request another reset link' },
};
const icons = { register: UserRoundPlus, login: LogIn, forgot: Mail, reset: KeyRound };

const notices: Record<string, string> = {
  required: 'Sign in to open your personal workspace.',
  expired: 'This link is invalid, expired or already used. Sign in if you’ve confirmed your account, or request a fresh password reset link.',
  'email-browser': 'This browser no longer has the original request. Open a fresh link in the same browser and profile that requested it. If your email is already confirmed, you can sign in here. For a password reset, request a fresh link here.',
  unavailable: 'Account services are unavailable on this instance.',
  connection: 'We couldn’t verify your session. Try signing in again.',
};

export function AuthPage({ mode, notice, next }: { mode: AuthMode; notice?: string; next?: string }) {
  const item = copy[mode];
  const available = Boolean(supabaseConfig() && authOrigin());
  const message = notice && Object.hasOwn(notices, notice) ? notices[notice] : undefined;
  const Icon = icons[mode];
  return <div className="auth-entry auth-panel">
    <Link className="text-link auth-back" href="/welcome"><ArrowLeft size={16} aria-hidden="true" /> Back to welcome</Link>
    <section className="auth-card" aria-labelledby="auth-title">
      <header className="auth-heading">
        <span className="metric-icon tone-peach"><Icon size={21} aria-hidden="true" /></span>
        <h1 id="auth-title">{item.title}</h1>
        <p>{item.description}</p>
      </header>
      {message && (available || notice !== 'unavailable') && <p role="status" className="auth-feedback">{message}</p>}
      {!available && <p role="status" className="auth-feedback">Account services are unavailable on this instance. The demo is available without an account.</p>}
      <AuthForm mode={mode} available={available} next={next} />
      <div className="auth-links">
        {mode === 'login' && <Link className="text-link" href="/forgot-password">Forgot your password?</Link>}
        <Link className="text-link" href={item.link}>{item.linkText}</Link>
      </div>
    </section>
  </div>;
}
