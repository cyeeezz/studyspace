import { spawn, type ChildProcess } from 'node:child_process';
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { expect, test } from '@playwright/test';

const app = 'http://127.0.0.1:3105';
const auth = 'http://127.0.0.1:3106';
const localDatabase = process.env.STUDYSPACE_TEST_POSTGREST === '1';
const database = 'http://127.0.0.1:3118';
let databaseUnavailable = false;
let rejectPersonalWrites = false;
let emailLimitRequests = 0;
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
  const claims = [encode({ alg: 'HS256', typ: 'JWT' }), encode({ sub: account.id, email: account.email, exp, role: 'authenticated' })].join('.');
  const jwt = claims + '.' + createHmac('sha256', 'studyspace-local-fixture-signing-key-32').update(claims).digest('base64url');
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
    response.writeHead(status, { 'content-type': 'application/json', 'x-supabase-api-version': '2024-01-01' }).end(JSON.stringify(body));
  }
  if (path.startsWith('/rest/v1/')) {
    if (rejectPersonalWrites && request.method !== 'GET') return reply(403, { code: 'fixture_write_rejected' });
    if (databaseUnavailable) return reply(404, { code: 'fixture_unavailable' });
    if (!localDatabase) return reply(200, []);
    try {
      const headers = new Headers();
      for (const key of ['authorization', 'content-type', 'accept', 'prefer']) {
        const value = request.headers[key];
        if (typeof value === 'string') headers.set(key, value);
      }
      const result = await fetch(database + path.slice('/rest/v1'.length) + url.search, {
        method: request.method, headers, body: raw || undefined,
      });
      response.writeHead(result.status, { 'content-type': result.headers.get('content-type') ?? 'application/json' }).end(await result.text());
    } catch { reply(503, { code: 'local_database_unavailable' }); }
    return;
  }
  if (path === '/auth/v1/signup' || path === '/auth/v1/recover') {
    if (payload.email === 'email-limit@example.test') {
      emailLimitRequests++;
      await new Promise(resolve => setTimeout(resolve, 250));
      return reply(429, { code: 'over_email_send_rate_limit' });
    }
    if (payload.email === 'invalid-address@example.test') return reply(422, { code: 'email_address_invalid' });
  }
  if (path === '/auth/v1/token') {
    if (payload.email === 'attempt-limit@example.test') return reply(429, { code: 'over_request_rate_limit' });
    if (payload.email === 'unconfirmed@example.test') return reply(400, { code: 'email_not_confirmed' });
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

  test('explains authentication limits and blocks a second submission while an email request is in flight', async ({ page }) => {
    const alert = page.getByRole('main').getByRole('alert');
    await page.goto(app + '/register');
    const address = page.getByLabel('Email address');
    const password = page.getByLabel('Password', { exact: true });
    const confirmation = page.getByLabel('Confirm password');
    const register = page.getByRole('button', { name: 'Create account' });
    await address.fill('mistyped-email');
    await password.fill('password-test');
    await confirmation.fill('password-test');
    await register.click();
    await expect(alert).toContainText('Enter a valid email address');
    await address.fill('invalid-address@example.test');
    await register.click();
    await expect(alert).toContainText('check for typos');
    await address.fill('email-limit@example.test');
    await password.fill('password-test');
    await confirmation.fill('password-test');
    const before = emailLimitRequests;
    await page.locator('.auth-form').evaluate((form: HTMLFormElement) => {
      form.requestSubmit();
      form.requestSubmit();
    });
    await expect(alert).toContainText('Too many emails were requested');
    expect(emailLimitRequests - before).toBe(1);

    await page.goto(app + '/forgot-password');
    await address.fill('email-limit@example.test');
    await page.getByRole('button', { name: 'Send reset link' }).click();
    await expect(alert).toContainText('Too many emails were requested');
    expect(emailLimitRequests - before).toBe(2);

    await page.goto(app + '/login');
    await address.fill('attempt-limit@example.test');
    await password.fill('password-test');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(alert).toContainText('Too many authentication attempts');
    await address.fill('unconfirmed@example.test');
    await password.fill('password-test');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(alert).toContainText('Confirm your email before signing in');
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
    expect(refreshed?.httpOnly).toBe(true);
    expect(await page.evaluate(name => document.cookie.includes(name), cookie.name)).toBe(false);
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

  test('reports unavailable personal data without substituting demo records', async ({ page }) => {
    await page.goto(app + '/login');
    await page.getByLabel('Email address').fill(accounts[0].email);
    await page.getByLabel('Password', { exact: true }).fill('password-test');
    databaseUnavailable = true;
    try {
      await page.getByRole('button', { name: 'Sign in' }).click();
      await expect(page.getByRole('main').getByRole('alert')).toContainText('Personal data is unavailable');
      await expect(page.getByText('Mathematics', { exact: true })).toHaveCount(0);
      await page.getByRole('banner').getByRole('link', { name: 'Explore demo' }).click();
      await expect(page.getByText('Demo workspace')).toBeVisible();
    } finally { databaseUnavailable = false; }
  });

  test('persists the personal workspace through PostgreSQL and isolates two accounts', async ({ page, browser }) => {
    test.skip(!localDatabase, 'Requires the disposable local PostgreSQL/PostgREST fixture.');
    test.setTimeout(90_000);
    const signInAs = async (target: typeof page, email: string) => {
      await target.goto(app + '/login');
      await target.getByLabel('Email address').fill(email);
      await target.getByLabel('Password', { exact: true }).fill('password-test');
      await target.getByRole('button', { name: 'Sign in' }).click();
      await expect(target).toHaveURL(app + '/account');
    };
    await signInAs(page, accounts[0].email);
    await page.goto(app + '/account/onboarding');
    const screenshots = process.env.STUDY_SCREENSHOTS;
    async function capture(stage: string) {
      const initial = page.viewportSize()!;
      for (const [device, width, height] of [['desktop', 1440, 900], ['tablet', 1024, 768], ['mobile', 390, 844]] as const) {
        await page.setViewportSize({ width, height });
        for (const colorScheme of ['light', 'dark'] as const) {
          await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
          await expect(page.locator('.workspace')).toHaveAttribute('data-theme', colorScheme);
          expect(await page.locator('.scroll-area').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
          if (stage === 'routine' && device === 'mobile') {
            const next = await page.getByRole('button', { name: 'Continue', exact: true }).boundingBox();
            expect(next && next.y + next.height).toBeLessThanOrEqual(height);
          }
          await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
          if (screenshots) await page.screenshot({ path: screenshots + '/' + stage + '-' + device + '-' + colorScheme + '.png',
            style: '.workspace { height: auto !important; min-height: 100vh; overflow: visible !important } .scroll-area { overflow: visible !important }', fullPage: true });
        }
      }
      await page.setViewportSize(initial);
      await page.emulateMedia({ colorScheme: 'light' });
    }

    await expect(page.getByLabel('Preferred display name')).toHaveValue('first');
    await page.getByLabel('Preferred display name').fill('Personal learner');
    await page.getByText('Change time zone', { exact: true }).click();
    await page.getByLabel('Time zone', { exact: true }).fill('Asia/Kuala_Lumpur');
    await page.getByText('Change time zone', { exact: true }).click();
    await capture('about');
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Your study routine' })).toBeVisible();
    await page.reload();
    await expect(page.getByText('5 hours across 5 study days.')).toBeVisible();
    await capture('routine');
    await page.getByRole('button', { name: /daily duration: 1 hour/ }).focus();
    await page.keyboard.press('Enter');
    await page.getByLabel('Exact daily duration').fill('0:30');
    await expect(page.getByText('2 hours 30 minutes across 5 study days.')).toBeVisible();
    await page.getByRole('button', { name: 'Monday' }).click();
    await expect(page.getByRole('button', { name: 'Monday' })).toHaveAttribute('aria-pressed', 'false');
    await page.getByRole('button', { name: 'Saturday' }).click();
    await page.getByRole('button', { name: 'Customise each day' }).click();
    await page.getByRole('button', { name: /Tuesday availability: 30 minutes/ }).click();
    await page.getByLabel('Exact Tuesday availability').fill('0:40');
    await page.getByRole('button', { name: /session duration: 25 minutes/ }).click();
    await page.getByLabel('Exact session duration').fill('0:45');
    await capture('routine-expanded');
    rejectPersonalWrites = true;
    try {
      await page.getByRole('button', { name: 'Continue', exact: true }).click();
      await expect(page.getByRole('main').getByRole('alert')).toContainText('couldn’t save');
      await expect(page.getByRole('button', { name: /Tuesday availability: 40 minutes/ })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Your study routine' })).toBeVisible();
    } finally { rejectPersonalWrites = false; }
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(page.getByLabel('Preferred display name')).toHaveValue('Personal learner');
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await expect(page.getByRole('button', { name: /Tuesday availability: 40 minutes/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /session duration: 45 minutes/ })).toBeVisible();
    await expect(page.getByText(/2 hours 40 minutes across 5 study days/)).toBeVisible();
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Your first subject' })).toBeVisible();
    const first = 'Algebra ' + randomUUID().slice(0, 8);
    const second = 'Astronomy ' + randomUUID().slice(0, 8);
    await page.getByRole('textbox', { name: 'Subject name' }).fill(first);
    await page.getByRole('button', { name: 'mint' }).click();
    await capture('subject');
    await page.getByRole('button', { name: 'Save subject' }).click();
    await expect(page.getByRole('link', { name: 'Manage', exact: true })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Subject name' })).toHaveCount(0);
    await page.getByText('Add an upcoming exam', { exact: true }).click();
    for (const [title, date, label] of [['Paper one', '2026-12-11', '11 Dec 2026'], ['Paper two', '2026-12-12', '12 Dec 2026']]) {
      await page.getByLabel('Exam title').fill(title);
      await page.getByLabel('Exam date').fill(date);
      await page.getByRole('button', { name: 'Add exam' }).click();
      await expect(page.getByText(title + ' · ' + label)).toBeVisible();
    }
    await page.getByLabel('Exam title').fill('Paper two');
    await page.getByLabel('Exam date').fill('2026-12-12');
    await page.getByRole('button', { name: 'Add exam' }).click();
    await expect(page.getByText('This exam is already saved for that date.')).toBeVisible();
    await expect(page.getByLabel('Exam title')).toHaveValue('Paper two');
    await page.getByText('Add a topic manually', { exact: true }).click();
    for (const title of ['Variables', 'Equations']) {
      await page.getByLabel('Topic title').fill(title);
      await page.getByRole('button', { name: 'Add topic' }).click();
      await expect(page.getByRole('listitem').filter({ hasText: new RegExp('^' + title + '$') })).toBeVisible();
    }
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'You’re ready.' })).toBeVisible();
    await expect(page.getByText(/2 hours 40 minutes available weekly/)).toBeVisible();
    await capture('ready');
    await page.getByRole('button', { name: 'Enter Studyspace' }).click();
    await expect(page.getByRole('heading', { name: 'Hello, Personal learner' })).toBeVisible();
    await page.goto(app + '/account/onboarding');
    await expect(page.getByRole('link', { name: 'Enter Studyspace' })).toBeVisible();
    await page.getByRole('link', { name: 'Enter Studyspace' }).click();
    await page.goto(app + '/account/profile');
    await page.getByRole('link', { name: 'Review setup' }).click();
    await expect(page.getByLabel('Preferred display name')).toHaveValue('Personal learner');
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await expect(page.getByRole('button', { name: /Tuesday availability: 40 minutes/ })).toBeVisible();
    await expect(page.getByText(/2 hours 40 minutes across 5 study days/)).toBeVisible();
    await page.getByRole('button', { name: /session duration: 45 minutes/ }).click();
    await page.getByLabel('Exact session duration').fill('0:25');
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Your subjects' })).toBeVisible();
    await expect(page.getByRole('link', { name: first })).toHaveCount(1);
    for (const text of ['Paper one · 11 Dec 2026', 'Paper two · 12 Dec 2026', 'Variables', 'Equations']) {
      await expect(page.getByText(text, { exact: true })).toHaveCount(1);
    }
    await expect(page.getByRole('button', { name: /add exam|add topic|save subject/i })).toHaveCount(0);
    await page.getByRole('link', { name: 'Continue' }).click();
    await expect(page.getByText(/25 minutes preferred sessions/)).toBeVisible();
    await page.getByRole('link', { name: 'Return to workspace' }).click();
    await expect(page.getByRole('link', { name: 'Personal setup' })).toHaveCount(0);
    await page.goto(app + '/account/onboarding');
    await expect(page.getByRole('link', { name: 'Enter Studyspace' })).toBeVisible();
    await page.getByRole('link', { name: 'Enter Studyspace' }).click();

    await page.getByRole('navigation', { name: 'Personal navigation' }).getByText('Subjects').click();
    await page.getByRole('textbox', { name: 'Subject name' }).fill(second);
    await page.getByRole('button', { name: 'Create subject' }).click();
    await expect(page.getByRole('link', { name: second })).toBeVisible();
    await page.getByText('Edit subject', { exact: true }).click();
    const edit = page.locator('details[open]').filter({ hasText: 'Edit subject' });
    await edit.getByLabel('Subject name').fill(first + ' revised');
    await edit.getByLabel('Subject colour').selectOption('mint');
    await edit.getByRole('button', { name: 'Save subject' }).click();
    await expect(page.getByRole('heading', { name: first + ' revised' })).toBeVisible();
    await page.getByRole('button', { name: 'Save relationship' }).click();
    await expect(page.getByText('Variables → Equations')).toBeVisible();
    await page.getByLabel('From topic').selectOption({ label: 'Equations' });
    await page.getByLabel('To topic').selectOption({ label: 'Variables' });
    await page.getByRole('button', { name: 'Save relationship' }).click();
    await expect(page.getByRole('main').getByRole('alert')).toContainText('conflict with your saved records');
    await page.getByRole('button', { name: 'List', exact: true }).click();
    await page.getByRole('button', { name: 'Variables', exact: true }).click();
    await expect(page.getByText('Not assessed', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Canvas', exact: true }).click();
    const node = page.locator('.react-flow__node').filter({ hasText: 'Variables' });
    await node.scrollIntoViewIfNeeded();
    const box = await node.boundingBox();
    if (!box) throw new Error('Graph node is not visible');
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 35, box.y + box.height / 2 + 28, { steps: 8 });
    await page.mouse.up();
    await expect.poll(async () => {
      const response = await page.request.get(auth + '/rest/v1/topics?select=position_x&title=eq.Variables', {
        headers: { Authorization: 'Bearer ' + session(accounts[0]).access_token },
      });
      const rows = await response.json() as { position_x: number | null }[];
      return Array.isArray(rows) && rows.some(row => row.position_x !== null);
    }).toBe(true);
    if (screenshots) {
      await page.screenshot({ path: screenshots + '/personal-subjects.png' });
    }
    await page.getByRole('button', { name: 'List', exact: true }).click();
    await page.getByRole('button', { name: 'Variables', exact: true }).click();
    await page.getByRole('link', { name: 'Open in Study' }).click();
    await expect(page.getByText('No notes, flashcards or quizzes for this topic yet.')).toBeVisible();
    if (screenshots) await page.screenshot({ path: screenshots + '/personal-study.png' });
    await page.getByRole('navigation', { name: 'Personal navigation' }).getByText('Calendar').click();
    await expect(page.getByLabel('Subject')).toContainText(second);
    await page.getByLabel('Subject').selectOption({ label: first + ' revised' });
    if (screenshots) await page.screenshot({ path: screenshots + '/personal-calendar.png' });

    await page.getByRole('navigation', { name: 'Personal navigation' }).getByText('Subjects').click();
    const paper = page.locator('.reading').filter({ hasText: 'Paper two' });
    await paper.getByText('Edit exam', { exact: true }).click();
    await paper.getByLabel('Exam title').fill('Paper two revised');
    await paper.getByRole('button', { name: 'Save exam' }).click();
    await expect(paper.getByText('Paper two revised · 12 Dec 2026')).toBeVisible();
    const topicCard = page.locator('.reading').filter({ has: page.locator('strong').filter({ hasText: /^Equations$/ }) });
    await topicCard.getByText('Edit topic', { exact: true }).click();
    await topicCard.getByLabel('Topic title').fill('Equations revised');
    await topicCard.getByRole('button', { name: 'Save topic' }).click();
    await expect(page.getByText('Variables → Equations revised', { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByText('Paper two revised · 12 Dec 2026')).toBeVisible();
    await expect(page.getByText('Variables → Equations revised', { exact: true })).toBeVisible();
    const revisedTopic = page.locator('.reading').filter({ has: page.locator('strong').filter({ hasText: /^Equations revised$/ }) });
    await revisedTopic.locator('summary').filter({ hasText: /^Remove topic$/ }).click();
    await revisedTopic.getByLabel('Confirm this change').check();
    await revisedTopic.getByRole('button', { name: 'Remove topic' }).click();
    await expect(page.getByText('Variables → Equations revised', { exact: true })).toHaveCount(0);
    await expect(revisedTopic).toHaveCount(0);

    const secondLink = page.getByRole('link', { name: second, exact: true });
    const secondId = new URL((await secondLink.getAttribute('href'))!, app).searchParams.get('subject');
    await secondLink.click();
    await page.getByText('Edit subject', { exact: true }).click();
    const stale = page.locator('details[open]').filter({ hasText: 'Edit subject' });
    const headers = { Authorization: 'Bearer ' + session(accounts[0]).access_token };
    const archive = await page.request.patch(auth + '/rest/v1/subjects?id=eq.' + secondId, {
      headers, data: { archived_at: new Date().toISOString() },
    });
    expect(archive.ok()).toBe(true);
    await stale.getByLabel('Subject name').fill('Stale edit');
    await stale.getByRole('button', { name: 'Save subject' }).click();
    await expect(page.getByRole('main').getByRole('alert')).toContainText('This record is no longer available');
    await page.reload();
    await expect(page.getByRole('link', { name: second, exact: true })).toHaveCount(0);


    const other = await browser.newContext({ viewport: { width: 390, height: 844 } });
    try {
      const mobile = await other.newPage();
      await signInAs(mobile, accounts[0].email);
      await expect(mobile.getByRole('heading', { name: 'Hello, Personal learner' })).toBeVisible();
      if (screenshots) await mobile.screenshot({ path: screenshots + '/personal-home-mobile.png' });
      await mobile.goto(app + '/account/profile');
      await expect(mobile.getByRole('group', { name: 'session duration' })).toHaveCount(0);
      await mobile.getByRole('button', { name: 'Edit study routine' }).click();
      await expect(mobile.getByRole('button', { name: /Tuesday availability: 40 minutes/ })).toBeVisible();
      await expect(mobile.getByRole('button', { name: /session duration: 25 minutes/ })).toBeVisible();
      await mobile.getByRole('button', { name: 'Close dialog' }).click();
      await mobile.getByRole('button', { name: 'Edit appearance' }).click();
      await expect(mobile.getByLabel('Time zone', { exact: true })).toHaveValue('Asia/Kuala_Lumpur');
      await mobile.getByLabel('Time zone', { exact: true }).fill('Europe/London');
      await mobile.getByRole('button', { name: 'Save profile' }).click();
      await expect(mobile.getByRole('status').filter({ hasText: 'Saved.' })).toBeVisible();
      await mobile.getByRole('button', { name: 'Close dialog' }).click();
      expect(await mobile.locator('.scroll-area').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
      if (screenshots) await mobile.screenshot({ path: screenshots + '/personal-profile-mobile.png' });
      await mobile.getByRole('button', { name: 'Sign out' }).click();
      await expect(mobile.getByText('You’re signed out.')).toBeVisible();
      await mobile.goto(app + '/account/subjects');
      await expect(mobile).toHaveURL(app + '/login?notice=required');
      await signInAs(mobile, accounts[0].email);
      await mobile.goto(app + '/account/profile');
      await expect(mobile.getByText('Europe/London', { exact: true })).toBeVisible();
      await mobile.getByRole('button', { name: 'Sign out' }).click();
      await expect(mobile.getByText('You’re signed out.')).toBeVisible();
      await signInAs(mobile, accounts[1].email);
      await expect(mobile.getByText(first + ' revised')).toHaveCount(0);
      await expect(mobile.getByText('Personal learner')).toHaveCount(0);
    } finally { await other.close(); }
  });

  test('resumes a legacy checkpoint, retains its cap and allows an empty workspace', async ({ page }) => {
    test.skip(!localDatabase, 'Requires the disposable local PostgreSQL/PostgREST fixture.');
    const headers = { Authorization: 'Bearer ' + session(accounts[1]).access_token };
    const profile = await page.request.post(auth + '/rest/v1/profiles', {
      headers, data: { display_name: 'Returning learner', timezone: 'UTC', onboarding_step: 3 },
    });
    expect(profile.ok()).toBe(true);
    const preferences = await page.request.post(auth + '/rest/v1/study_preferences', {
      headers, data: { weekday_minutes: [15, 30, 0, 0, 0, 0, 0], weekly_limit: 40, session_minutes: 25 },
    });
    expect(preferences.ok()).toBe(true);
    await page.goto(app + '/login');
    await page.getByLabel('Email address').fill(accounts[1].email);
    await page.getByLabel('Password', { exact: true }).fill('password-test');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('heading', { name: 'Hello, Returning learner' })).toBeVisible();
    await page.goto(app + '/account/onboarding');
    await expect(page.getByRole('heading', { name: 'Your study routine' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Tuesday availability: 30 minutes/ })).toBeVisible();
    await page.getByRole('button', { name: /Use 15 minutes on selected days/ }).click();
    await page.getByRole('button', { name: /daily duration: 15 minutes/ }).click();
    await page.getByLabel('Exact daily duration').fill('2:00');
    await expect(page.getByText(/Current cap: 40 minutes/)).toBeVisible();
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.getByRole('button', { name: 'Skip for now' }).click();
    await expect(page.getByText('No subjects yet')).toBeVisible();
    await expect(page.getByText(/40 minutes available weekly/)).toBeVisible();
    await page.getByRole('button', { name: 'Enter Studyspace' }).click();
    await expect(page.getByText('Your workspace is empty')).toBeVisible();
  });

});
