import { spawn, type ChildProcess } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { expect, test } from '@playwright/test';

const app = 'http://127.0.0.1:3105';
const auth = 'http://127.0.0.1:3106';
const accounts = [
  { id: '68a9f953-466d-420f-ac99-dd4496631221', email: 'first@example.test' },
  { id: '10f5f5a7-ef32-465c-b90b-b654eb8143cc', email: 'second@example.test' },
];
const encode = (data: object) => Buffer.from(JSON.stringify(data)).toString('base64url');
function user(account: typeof accounts[number]) {
  return { ...account, aud: 'authenticated', role: 'authenticated', created_at: '2026-12-10T00:00:00Z', app_metadata: {}, user_metadata: {} };
}
function session(account: typeof accounts[number], expiresIn = 3600) {
  const exp = Math.floor(Date.now() / 1000) + expiresIn;
  const jwt = [encode({ alg: 'HS256', typ: 'JWT' }), encode({ sub: account.id, email: account.email, exp, role: 'authenticated' }), 'bW9jaw'].join('.');
  return { access_token: jwt, refresh_token: 'mock-refresh-' + account.id, expires_in: expiresIn, token_type: 'bearer', user: user(account) };
}
const emails = new Map<string, { challenge: string; redirect: string }>();
const pendingCodes = new Map<string, string>();

const confirmationLink = (kind: 'signup' | 'recover') => auth + '/auth/v1/verify?' + new URLSearchParams({ token: kind });
const provider = createServer(async (request, response) => {
  const url = new URL(request.url ?? '/', auth);
  const path = url.pathname;
  let raw = '';
  for await (const data of request) raw += data;
  const payload = JSON.parse(raw || '{}');
  const token = request.headers.authorization?.split(' ')[1];
  const claims = token?.includes('.') ? JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()) : {};
  const identity = accounts.find(account => claims.sub === account.id);
  function reply(status: number, body: object) {
    response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
  }
  switch (path) {
    case '/auth/v1/token': {
      if (url.searchParams.get('grant_type') === 'pkce') {
        const challenge = pendingCodes.get(payload.auth_code);
        const supplied = createHash('sha256').update(payload.code_verifier ?? '').digest('base64url');
        if (!challenge || supplied !== challenge) return reply(400, { code: 'flow_state_not_found', msg: 'Invalid or used code' });
        pendingCodes.delete(payload.auth_code);
        return reply(200, session(accounts[0]));
      }
      if (url.searchParams.get('grant_type') === 'refresh_token') {
        const account = accounts.find(item => payload.refresh_token === 'mock-refresh-' + item.id);
        return account ? reply(200, session(account)) : reply(400, { code: 'refresh_token_not_found' });
      }
      const account = accounts.find(item => item.email === payload.email);
      return account && payload.password === 'password-test' ? reply(200, session(account)) : reply(400, { code: 'invalid_credentials', msg: 'Mock invalid credentials' });
    }
    case '/auth/v1/user': return identity ? reply(200, user(identity)) : reply(401, { code: 'bad_jwt', msg: 'No session' });
    case '/auth/v1/signup':
    case '/auth/v1/recover': {
      const redirect = url.searchParams.get('redirect_to');
      if (!redirect || !payload.code_challenge || payload.code_challenge_method !== 's256') return reply(400, { code: 'validation_failed' });
      emails.set(path.endsWith('/signup') ? 'signup' : 'recover', { challenge: payload.code_challenge, redirect });
      return reply(200, path.endsWith('/signup') ? user(accounts[0]) : {});
    }
    case '/auth/v1/verify': {
      if (request.method === 'GET') {
        const kind = url.searchParams.get('token') ?? '';
        const email = emails.get(kind);
        if (!email) return reply(403, { code: 'otp_expired' });
        emails.delete(kind);
        const code = randomUUID();
        pendingCodes.set(code, email.challenge);
        const callback = new URL(email.redirect);
        callback.searchParams.set('code', code);
        // Untrusted URL hints must not turn an ordinary signup into recovery.
        callback.searchParams.set('type', kind === 'signup' ? 'recovery' : 'email');
        callback.searchParams.set('next', 'https://example.invalid');
        return response.writeHead(303, { Location: callback.href }).end();
      }
      return payload.token_hash === 'mock_confirm_token_1234567' ? reply(200, session(accounts[0])) : reply(403, { code: 'otp_expired', msg: 'Expired' });
    }
    case '/auth/v1/logout': return reply(200, {});
    default: return reply(404, {});
  }
});

test.describe('account flows with a local Auth API fixture', () => {
  test.skip(process.env.STUDYSPACE_MOCK_AUTH !== '1', 'Run the configured Auth fixture against a fresh, credential-free production build.');
  let server: ChildProcess;

  test.beforeAll(async () => {
    await new Promise<void>((resolve, reject) => provider.once('error', reject).listen(3106, '127.0.0.1', resolve));
    server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', '3105'], {
      env: { ...process.env, NEXT_PUBLIC_SUPABASE_URL: auth, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test_fixture', STUDYSPACE_AUTH_ORIGIN: app },
      stdio: 'ignore',
    });
    await expect.poll(async () => (await fetch(app + '/welcome').catch(() => null))?.status, { timeout: 25_000 }).toBe(200);
  });
  test.afterAll(() => { server?.kill(); provider.close(); });

  test('validates, registers and safely confirms a test account', async ({ page }) => {
    await page.goto(app + '/register');
    if (process.env.STUDY_SCREENSHOTS) await page.screenshot({ path: process.env.STUDY_SCREENSHOTS + '/registration.png' });
    await page.getByLabel('Email address').fill('first@example.test');
    await page.getByLabel('Password', { exact: true }).fill('password-test');
    await page.getByLabel('Confirm password').fill('different-test');
    await page.getByRole('button', { name: 'Show password' }).click();
    await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByRole('main').getByRole('alert')).toHaveText('Passwords must match.');
    await page.getByLabel('Password', { exact: true }).fill('password-test');
    await page.getByLabel('Confirm password').fill('password-test');
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByText(/check your email for a confirmation link/)).toBeVisible();
    await page.goto(app + '/auth/confirm?token_hash=mock_confirm_token_1234567&type=email&next=https://example.invalid');
    await expect(page).toHaveURL(app + '/account');
    await expect(page.getByText('Signed in as first@example.test')).toBeVisible();
    await page.goto(app + '/forgot-password');
    await page.getByLabel('Email address').fill('first@example.test');
    await page.getByRole('button', { name: 'Send reset link' }).click();
    await expect(page.getByText(/check your email for a password reset link/)).toBeVisible();
    await page.goto(app + '/auth/confirm?token_hash=mock_confirm_token_1234567&type=recovery');
    await expect(page).toHaveURL(app + '/reset-password');
    await expect(page.getByRole('heading', { name: 'Choose a new password' })).toBeVisible();
    await page.getByLabel('Password', { exact: true }).fill('updated-password-test');
    await page.getByLabel('Confirm password').fill('updated-password-test');
    await page.getByRole('button', { name: 'Save password' }).click();
    await expect(page).toHaveURL(app + '/account');
    await page.goto(app + '/reset-password');
    await expect(page).toHaveURL(app + '/forgot-password');
  });

  test('default confirmation and recovery links exchange PKCE codes in the requesting browser', async ({ page, browser }) => {
    await page.goto(app + '/register');
    await page.getByLabel('Email address').fill(accounts[0].email);
    await page.getByLabel('Password', { exact: true }).fill('password-test');
    await page.getByLabel('Confirm password').fill('password-test');
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByText(/open it in this browser/)).toBeVisible();
    expect(emails.get('signup')?.redirect).toBe(app + '/auth/confirm');
    const link = await page.request.get(confirmationLink('signup'), { maxRedirects: 0 });
    const callback = link.headers().location;
    const other = await browser.newContext();
    try {
      const response = await other.request.get(callback, { maxRedirects: 0 });
      expect(response.headers().location).toBe('/login?notice=email-browser');
    } finally {
      await other.close();
    }
    await page.goto(callback);
    await expect(page).toHaveURL(app + '/account');
    await expect(page.getByText('Signed in as first@example.test')).toBeVisible();
    const replay = await page.request.get(callback, { maxRedirects: 0 });
    expect(replay.headers().location).toBe('/login?notice=email-browser');

    await page.goto(app + '/forgot-password');
    await page.getByLabel('Email address').fill(accounts[0].email);
    await page.getByRole('button', { name: 'Send reset link' }).click();
    await expect(page.getByText(/open it in this browser/)).toBeVisible();
    // An invalid provider code with a verifier must not establish a recovery session.
    const oldChallenge = emails.get('recover')?.challenge;
    const invalid = await page.request.get(app + '/auth/confirm?code=expired-code-123456789', { maxRedirects: 0 });
    expect(invalid.headers().location).toBe('/login?notice=expired');
    await page.getByRole('button', { name: 'Send reset link' }).click();
    await expect.poll(() => emails.get('recover')?.challenge).not.toBe(oldChallenge);
    await page.goto(confirmationLink('recover'));
    await expect(page).toHaveURL(app + '/reset-password');
    await page.getByLabel('Password', { exact: true }).fill('updated-password-test');
    await page.getByLabel('Confirm password').fill('updated-password-test');
    await page.getByRole('button', { name: 'Save password' }).click();
    await expect(page).toHaveURL(app + '/account');
  });

  test('refreshes an expired session on a protected route and returns a fresh browser cookie', async ({ page }) => {
    const stale = session(accounts[0], -60);
    const cookie = {
      name: 'sb-127-auth-token',
      value: 'base64-' + encode({ ...stale, expires_at: Math.floor(Date.now() / 1000) - 60 }),
      url: app,
    };
    await page.context().addCookies([cookie]);

    await page.goto(app + '/account');
    await expect(page.getByText('Signed in as first@example.test')).toBeVisible();
    const refreshed = (await page.context().cookies(app)).find(item => item.name === cookie.name);
    expect(Boolean(refreshed && refreshed.value !== cookie.value)).toBe(true);
    await page.reload();
    await expect(page.getByText('Signed in as first@example.test')).toBeVisible();
  });

  test('protects personal pages, reports login errors and isolates sign-out and account switching', async ({ page }) => {
    await page.goto(app + '/account/onboarding');
    await expect(page).toHaveURL(app + '/login?notice=required');
    if (process.env.STUDY_SCREENSHOTS) await page.screenshot({ path: process.env.STUDY_SCREENSHOTS + '/login.png' });
    await page.getByLabel('Email address').fill('first@example.test');
    await page.getByLabel('Password', { exact: true }).fill('incorrect');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('main').getByRole('alert')).toHaveText('The email or password was incorrect.');
    await page.getByLabel('Password', { exact: true }).fill('password-test');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByText('Signed in as first@example.test')).toBeVisible();
    await expect(page.getByText('Your workspace is empty')).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Primary navigation' })).toHaveCount(0);
    await page.getByRole('link', { name: 'Explore demo' }).click();
    await expect(page.getByText('Demo workspace')).toBeVisible();
    await page.goto(app + '/account');
    await expect(page.getByText('Signed in as first@example.test')).toBeVisible();
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.getByText('You’re signed out.')).toBeVisible();
    if (process.env.STUDY_SCREENSHOTS) {
      await page.goto(app + '/welcome');
      await page.screenshot({ path: process.env.STUDY_SCREENSHOTS + '/welcome.png' });
    }
    await page.goto(app + '/account');
    await expect(page).toHaveURL(app + '/login?notice=required');
    await page.getByLabel('Email address').fill('second@example.test');
    await page.getByLabel('Password', { exact: true }).fill('password-test');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByText('Signed in as second@example.test')).toBeVisible();
    await expect(page.getByText('Signed in as first@example.test')).toHaveCount(0);
    await expect(page.getByText('Your workspace is empty')).toBeVisible();
  });
});
