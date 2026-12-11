import { z } from 'zod';
import { validatedOrigin } from './supabase/config';

export const authModes = ['register', 'login', 'forgot', 'reset'] as const;
export type AuthMode = typeof authModes[number];
export type AuthActionState = { error?: string; message?: string };
export const recoveryCookie = 'studyspace-recovery';

const email = z.string().trim().max(254, 'Enter an email address with no more than 254 characters.').pipe(z.email({ error: 'Enter a valid email address.' }));
const password = z.string().min(8, 'Use at least 8 characters for your password.').max(72, 'Use no more than 72 characters.').refine(value => new TextEncoder().encode(value).length <= 72, 'Use a password with up to 72 UTF-8 bytes.');
const loginPassword = z.string().min(1, 'Enter your password.').max(1024);
const registration = z.object({ email, password, confirmPassword: z.string() }).refine(value => value.password === value.confirmPassword, 'Passwords must match.');
const reset = z.object({ password, confirmPassword: z.string() }).refine(value => value.password === value.confirmPassword, 'Passwords must match.');

export function readAuthInput(mode: AuthMode, form: FormData) {
  const input = {
    email: typeof form.get('email') === 'string' ? String(form.get('email')).trim() : '',
    password: typeof form.get('password') === 'string' ? String(form.get('password')) : '',
    confirmPassword: typeof form.get('confirmPassword') === 'string' ? String(form.get('confirmPassword')) : '',
  };
  const parser = { login: z.object({ email, password: loginPassword }), register: registration, forgot: z.object({ email }), reset }[mode];
  const result = parser.safeParse(input);
  return result.success ? { input } : { error: result.error.issues[0]?.message ?? 'Check your details and try again.' };
}

export function authOrigin(value = process.env.STUDYSPACE_AUTH_ORIGIN) {
  return validatedOrigin(value === undefined ? 'http://localhost:3000' : value);
}

type ConfirmationInput =
  | { kind: 'code'; code: string; flowId?: string }
  | { kind: 'token'; token_hash: string; type: 'email' | 'recovery' };

export function confirmationInput(query: URLSearchParams): ConfirmationInput | null {
  if (query.has('error') || query.has('error_code')) return null;
  const code = query.get('code');
  if (query.has('code')) {
    const flowId = query.get('sb_flow_id');
    if (query.getAll('code').length !== 1 || query.has('token_hash') || !code || !/^[A-Za-z0-9_-]{16,256}$/.test(code) ||
      query.getAll('sb_flow_id').length > 1 || (flowId !== null && !/^[A-Za-z0-9_-]{8,64}$/.test(flowId))) return null;
    return { kind: 'code', code, flowId: flowId ?? undefined };
  }
  const token = query.get('token_hash');
  const type = query.get('type');
  if (query.getAll('token_hash').length !== 1 || query.getAll('type').length !== 1 ||
    !token || !/^[A-Za-z0-9_-]{16,256}$/.test(token) || (type !== 'email' && type !== 'recovery')) return null;
  return { kind: 'token', token_hash: token, type };
}

export function authError(error: { code?: string; status?: number }, mode: AuthMode) {
  if (error.code === 'over_email_send_rate_limit') return 'Too many emails were requested. Wait before requesting another. If a link has already arrived, check your inbox and spam folder and use the newest link.';
  if (error.code === 'over_request_rate_limit' || error.status === 429) return 'Too many authentication attempts. Wait before trying again.';
  if (error.code === 'email_address_invalid' || error.code === 'invalid_email') return 'Enter a valid email address and check for typos.';
  if (error.code === 'email_address_not_authorized') return 'This address can’t receive account emails on this instance. Check the address you entered.';
  if (error.code === 'email_not_confirmed') return 'Confirm your email before signing in. Check your inbox and spam folder for the confirmation link.';
  if (error.code === 'weak_password' || error.code === 'same_password') return 'Choose a different password that meets the requirements.';
  if (!error.status || error.status >= 500) return 'Account services are temporarily unavailable. Try again in a moment.';
  if (mode === 'login') return 'The email or password was incorrect.';
  return 'We couldn’t complete this request. Check your details and try again.';
}

// Return-to-page after sign-in. Only same-site personal workspace paths are accepted: anything absolute,
// protocol-relative, with a backslash or control character, or outside /account is rejected (no open redirects).
export const returnPathHeader = 'x-studyspace-path';
export function safeReturnPath(value: unknown): string | null {
  if (typeof value !== 'string' || !value.startsWith('/') || value.length > 512 || /[\\\u0000-\u001f]/.test(value) || value.startsWith('//')) return null;
  try {
    const url = new URL(value, 'http://studyspace.invalid');
    if (url.origin !== 'http://studyspace.invalid') return null;
    if (url.pathname !== '/account' && !url.pathname.startsWith('/account/')) return null;
    return url.pathname + url.search;
  } catch { return null; }
}
