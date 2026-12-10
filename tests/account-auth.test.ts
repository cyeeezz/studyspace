import { expect, test } from 'vitest';
import { authError, authOrigin, confirmationInput, readAuthInput } from '../src/lib/account-auth';
import { supabaseConfig } from '../src/lib/supabase/config';

test('configuration accepts a publishable key and validates origins', () => {
  expect(supabaseConfig('', '')).toBeNull();
  expect(supabaseConfig('https://sample.supabase.co', 'sb_secret_fake')).toBeNull();
  expect(supabaseConfig('https://sample.supabase.co/', 'sb_publishable_fake')?.url).toBe('https://sample.supabase.co');
  expect(authOrigin('https://app.example/path')).toBeNull();
  expect(authOrigin('https://app.example@elsewhere.example')).toBeNull();
  expect(authOrigin('http://app.example')).toBeNull();
});

test('registration validates passwords and callback rejects ambiguous or unsupported input', () => {
  const form = new FormData();
  form.set('email', ' test@example.com ');
  form.set('password', 'a valid password');
  form.set('confirmPassword', 'different password');
  expect(readAuthInput('register', form).error).toBe('Passwords must match.');
  form.set('confirmPassword', 'a valid password');
  expect(readAuthInput('register', form).input?.email).toBe('test@example.com');
  const base = 'token_hash=mock_confirm_token_1234567&type=email';
  expect(confirmationInput(new URLSearchParams(base + '&next=https://elsewhere.example'))).toMatchObject({ kind: 'token', type: 'email' });
  expect(confirmationInput(new URLSearchParams(base + '&type=recovery'))).toBeNull();
  expect(confirmationInput(new URLSearchParams('token_hash=mock_confirm_token_1234567&type=invite'))).toBeNull();
  expect(authError({ status: 503 }, 'login')).toContain('temporarily unavailable');
});


test('default links accept only one PKCE code and never trust a destination or recovery hint', () => {
  const code = 'mock-code-1234567890';
  const params = new URLSearchParams(`code=${code}&type=recovery&next=//example.invalid`);
  expect(confirmationInput(params)).toEqual({ kind: 'code', code, flowId: undefined });
  for (const suffix of ['&code=other', '&token_hash=mock_confirm_token_1234567', '&error_code=otp_expired', '&sb_flow_id=bad']) {
    expect(confirmationInput(new URLSearchParams(`code=${code}${suffix}`))).toBeNull();
  }
});

test('distinguishes auth request limits from email limits and invalid addresses', () => {
  expect(authError({ status: 429 }, 'login')).toContain('Too many authentication attempts');
  expect(authError({ code: 'over_email_send_rate_limit', status: 429 }, 'register')).toContain('Too many emails were requested');
  expect(authError({ code: 'email_address_invalid', status: 422 }, 'forgot')).toContain('check for typos');
  expect(authError({ code: 'email_not_confirmed', status: 400 }, 'login')).toContain('confirmation link');
});
