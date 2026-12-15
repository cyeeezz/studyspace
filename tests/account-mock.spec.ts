import { spawn, type ChildProcess } from 'node:child_process';
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { expect, test } from '@playwright/test';
import { samplePdf } from './fixtures/material-pdf';

const app = 'http://127.0.0.1:3105';
const auth = 'http://127.0.0.1:3106';
const localDatabase = process.env.STUDYSPACE_TEST_POSTGREST === '1';
const database = 'http://127.0.0.1:3118';
let databaseUnavailable = false;
let analysisHistoryError: 'PGRST205' | '42501' | null = null;
let rejectPersonalWrites = false;
let emailLimitRequests = 0;
let failMaterialDownload = false;
const materialObjects = new Map<string, Buffer>();
const tourProfiles = new Map<string, { display_name: string; timezone: string; appearance: string; onboarding_step: number }>();
let populatedTourAccount = '';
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
  const incoming: Buffer[] = [];
  for await (const data of request) incoming.push(Buffer.from(data));
  const bytes = Buffer.concat(incoming);
  const raw = bytes.toString('utf8');
  const token = request.headers.authorization?.split(' ')[1];
  const claims = token?.includes('.') ? JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()) : {};
  const identity = accounts.find(account => claims.sub === account.id);
  function reply(status: number, body: object) {
    response.writeHead(status, { 'content-type': 'application/json', 'x-supabase-api-version': '2024-01-01' }).end(JSON.stringify(body));
  }
  const storagePrefix = '/storage/v1/object/study-materials';
  if (path === storagePrefix || path.startsWith(storagePrefix + '/')) {
    if (!identity) return reply(401, {});
    const key = path.slice(storagePrefix.length + 1);
    const owned = (name: string) => name.startsWith(identity.id + '/');
    if (request.method === 'POST' && owned(key)) {
      if (materialObjects.has(key)) return reply(409, { message: 'Fixture duplicate' });
      const body = new Request(auth, {
        method: 'POST', headers: { 'Content-Type': request.headers['content-type'] ?? '' }, body: new Uint8Array(bytes),
      });
      const form = await body.formData();
      const file = [...form.values()].find(value => typeof value !== 'string');
      if (!(file instanceof Blob)) return reply(400, {});
      materialObjects.set(key, Buffer.from(await file.arrayBuffer()));
      return reply(200, { Key: 'study-materials/' + key, Id: randomUUID() });
    }
    if (request.method === 'GET' && owned(key)) {
      if (failMaterialDownload) {
        failMaterialDownload = false;
        return reply(503, { message: 'Fixture download unavailable' });
      }
      const value = materialObjects.get(key);
      if (!value) return reply(404, {});
      response.writeHead(200, { 'Content-Type': 'application/octet-stream' }).end(value);
      return;
    }
    if (request.method === 'DELETE' && path === storagePrefix) {
      const names = JSON.parse(raw).prefixes as string[];
      names.filter(owned).forEach(name => materialObjects.delete(name));
      return response.writeHead(200, { 'content-type': 'application/json' }).end('[]');
    }
    return reply(403, {});
  }
  const payload = JSON.parse(raw || '{}');
  if (path.startsWith('/rest/v1/')) {
    const tourProfile = identity && tourProfiles.get(identity.id);
    if (path === '/rest/v1/profiles' && tourProfile) {
      if (request.method === 'PATCH') Object.assign(tourProfile, payload);
      return reply(200, [tourProfile]);
    }
    if (identity?.id === populatedTourAccount && path === '/rest/v1/subjects') return reply(200, [{ id: 'a323a3ca-cd17-4cfe-8e74-2c77e0919461', name: 'Fixture Biology', colour: 'blue' }]);
    if (identity?.id === populatedTourAccount && path === '/rest/v1/topics') return reply(200, [{ id: 'd558912c-d3cb-47fc-9f15-d9f48272c7a5', subject_id: 'a323a3ca-cd17-4cfe-8e74-2c77e0919461', title: 'Fixture cells', summary: '', objectives: '', parent_id: null, difficulty: 'medium', position_x: null, position_y: null }]);
    if (path === '/rest/v1/topic_analysis_runs' && analysisHistoryError) {
      return reply(analysisHistoryError === '42501' ? 403 : 404, { code: analysisHistoryError, message: 'Private fixture database detail' });
    }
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

// After sign-in a new account is sent on to setup; wait until the page has settled on setup or Home.
async function expectLanded(page: import('@playwright/test').Page) {
  await expect(page).toHaveURL(/\/account(\/onboarding)?$/);
  await expect(page.locator('#setup-title, .home-head').first()).toBeVisible();
}

// Account details and sign-out live on Profile (Home shows only the greeting); this confirms which account is signed in.
async function expectSignedIn(page: import('@playwright/test').Page, email: string) {
  await page.goto(app + '/account/profile');
  await expect(page.locator('main').getByText(email, { exact: true })).toBeVisible();
}

test.describe('account flows with a local Auth API fixture', () => {
  test.skip(process.env.STUDYSPACE_MOCK_AUTH !== '1', 'Run the configured Auth fixture against a fresh, credential-free production build.');
  let server: ChildProcess;

  test.beforeAll(async () => {
    await new Promise<void>((resolve, reject) => provider.once('error', reject).listen(3106, '127.0.0.1', resolve));
    server = spawn(process.execPath, ['scripts/server-runtime.mjs', 'start', '-H', '127.0.0.1', '-p', '3105'], {
      env: {
        ...process.env, NEXT_PUBLIC_SUPABASE_URL: auth, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test_fixture', STUDYSPACE_AUTH_ORIGIN: app,
        STUDYSPACE_TOPIC_ANALYSIS_ENABLED: process.env.STUDYSPACE_TEST_ANALYSIS === '1' ? '1' : '',
        FIREWORKS_API_KEY: 'fixture-topic-analysis-key', FIREWORKS_MODEL: 'accounts/fixture/models/topic-analysis',
        ...(process.env.STUDYSPACE_TEST_ANALYSIS === '1' ? { NODE_OPTIONS: '--import=./tests/fixtures/analysis-fetch.mjs' } : {}),
      },
      stdio: 'ignore',
    });
    await expect.poll(async () => (await fetch(app + '/welcome').catch(() => null))?.status, { timeout: 25_000 }).toBe(200);
  });
  test.afterAll(() => { server?.kill(); provider.close(); });

  test('contextual personal tours support incomplete setup, completion and independent accounts', async ({ page }) => {
    for (const [index, account] of accounts.entries()) {
      tourProfiles.set(account.id, { display_name: 'Test learner', timezone: 'UTC', appearance: 'light', onboarding_step: index === 0 ? 0 : 8 });
    }
    const login = async (email: string) => {
      await page.goto(app + '/login');
      await page.getByLabel('Email address').fill(email);
      await page.getByLabel('Password', { exact: true }).fill('password-test');
      await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    };
    const tour = page.locator('.product-tour');
    try {
      await page.goto(app + '/demo');
      await page.getByRole('button', { name: 'Skip walkthrough' }).click();
      await login(accounts[0].email);
      await expect(page).toHaveURL(/\/account\/onboarding/);
      await expect(tour).toContainText('Setup · About you');
      await tour.getByRole('button', { name: 'Skip', exact: true }).click();
      // Leaving required setup does not remove help or bypass the actual setup validation.
      await page.goto(app + '/account?setup=later');
      await expect(page.getByRole('region', { name: 'Studyspace walkthrough' })).toBeVisible();
      await page.getByRole('button', { name: 'Skip walkthrough' }).click();
      await page.getByRole('button', { name: 'Tutorial help' }).click();
      await page.getByRole('button', { name: 'Restart current tour' }).click();
      await expect(tour).toBeVisible();
      await tour.getByRole('button', { name: 'Skip', exact: true }).click();
      tourProfiles.get(accounts[0].id)!.onboarding_step = 7;
      await page.goto(app + '/account/onboarding');
      await page.getByRole('button', { name: 'Tutorial help' }).click();
      await page.getByRole('button', { name: 'Restart current tour' }).click();
      await expect(tour).toContainText('Setup · Ready');
      await tour.getByRole('button', { name: 'Skip', exact: true }).click();
      await page.getByRole('button', { name: 'Enter Studyspace' }).click();
      await expect(page).toHaveURL(app + '/account');
      await expect(tour).toHaveCount(0);
      await page.getByRole('button', { name: 'Tutorial help' }).click();
      await page.getByRole('button', { name: 'Restart current tour' }).click();
      await expect(tour).toContainText('Home');
      await tour.getByRole('button', { name: 'Skip all tours' }).click();
      await page.goto(app + '/account/profile');
      await page.getByRole('button', { name: 'Sign out' }).click();
      await login(accounts[1].email);
      await expect(page.getByRole('region', { name: 'Studyspace walkthrough' })).toBeVisible();
      await page.getByRole('button', { name: 'Skip walkthrough' }).click();
      await page.goto(app + '/account/profile');
      await page.getByRole('button', { name: 'Sign out' }).click();
      await login(accounts[0].email);
      await expect(page.getByRole('button', { name: 'Tutorial help' })).toBeVisible();
      await expect(tour).toHaveCount(0);
    } finally {
      tourProfiles.clear();
    }
  });

  test('contextual tours activate Home after setup and guide populated personal Materials without requests', async ({ page }) => {
    tourProfiles.set(accounts[0].id, { display_name: 'Test learner', timezone: 'UTC', appearance: 'light', onboarding_step: 7 });
    try {
      await page.goto(app + '/login');
      await page.getByLabel('Email address').fill(accounts[0].email);
      await page.getByLabel('Password', { exact: true }).fill('password-test');
      await page.getByRole('button', { name: 'Sign in', exact: true }).click();
      await expect(page.locator('.product-tour')).toContainText('Setup · Ready');
      await page.locator('.product-tour').getByRole('button', { name: 'Skip', exact: true }).click();
      await page.getByRole('button', { name: 'Enter Studyspace' }).click();
      await expect(page.getByRole('region', { name: 'Studyspace walkthrough' })).toBeVisible();
      await page.getByRole('button', { name: 'Skip walkthrough' }).click();
      populatedTourAccount = accounts[0].id;
      await page.goto(app + '/account/subjects');
      await page.getByRole('button', { name: 'Tutorial help' }).click();
      await page.getByRole('button', { name: 'Restart current tour' }).click();
      await expect(page.locator('.product-tour')).toContainText('Build your workspace');
      await expect(page.getByText('Fixture Biology', { exact: true }).first()).toBeVisible();
      await page.getByRole('link', { name: 'Materials', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Browse files' })).toBeVisible();
      await page.getByRole('button', { name: 'Tutorial help' }).click();
      await page.getByRole('button', { name: 'Restart current tour' }).click();
      await expect(page.locator('.product-tour')).toContainText('Bring readable materials');
      await expect(page.locator('.product-tour')).not.toContainText('filenames only');
      await page.getByRole('button', { name: 'Paste text', exact: true }).click();
      await expect(page.locator('dialog .product-tour')).toContainText('Name this material');
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await page.getByRole('link', { name: 'Knowledge Map', exact: true }).click();
      await expect(page.locator('.graph-legend')).toBeVisible();
      await page.getByRole('button', { name: 'Tutorial help' }).click();
      await page.getByRole('button', { name: 'Restart current tour' }).click();
      await expect(page.locator('.product-tour')).toContainText('Knowledge map');
    } finally { populatedTourAccount = ''; tourProfiles.clear(); }
  });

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
    await expectLanded(page);
    await expectSignedIn(page, 'first@example.test');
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
    await expectLanded(page);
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
    await expectLanded(page);
    await expectSignedIn(page, 'first@example.test');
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
    await expectLanded(page);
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
    await expectLanded(page);
    const refreshed = (await page.context().cookies(app)).find(item => item.name === cookie.name);
    expect(Boolean(refreshed && refreshed.value !== cookie.value)).toBe(true);
    expect(refreshed?.httpOnly).toBe(true);
    expect(await page.evaluate(name => document.cookie.includes(name), cookie.name)).toBe(false);
    await page.reload();
    await expectSignedIn(page, 'first@example.test');
  });

  test('protects personal pages, reports login errors and isolates sign-out and account switching', async ({ page }) => {
    await page.goto(app);
    await expect(page).toHaveURL(app + '/');
    await expect(page.getByRole('heading', { name: 'Bring your revision together.' })).toBeVisible();
    await page.goto(app + '/account/onboarding');
    // Sign-in remembers the requested personal page (validated) and returns there afterwards.
    await expect(page).toHaveURL(app + '/login?notice=required&next=%2Faccount%2Fonboarding');
    if (process.env.STUDY_SCREENSHOTS) await page.screenshot({ path: process.env.STUDY_SCREENSHOTS + '/login.png' });
    await page.getByLabel('Email address').fill('first@example.test');
    await page.getByLabel('Password', { exact: true }).fill('incorrect');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('main').getByRole('alert')).toHaveText('The email or password was incorrect.');
    await page.getByLabel('Password', { exact: true }).fill('password-test');
    await page.getByRole('button', { name: 'Sign in' }).click();
    // A brand-new account starts in setup; leaving setup returns to an empty Home without looping back.
    await expect(page.getByRole('heading', { name: 'Let’s make it yours.' })).toBeVisible();
    await page.getByRole('link', { name: 'Leave setup' }).click();
    await expect(page.getByText('Your workspace is empty')).toBeVisible();
    // Home has no account details or sign-out control.
    await expect(page.getByRole('button', { name: 'Sign out' })).toHaveCount(0);
    await expect(page.getByText('first@example.test')).toHaveCount(0);
    await expect(page.getByRole('navigation', { name: 'Primary navigation' })).toHaveCount(0);
    await page.getByRole('link', { name: 'Explore demo' }).click();
    await expect(page).toHaveURL(app + '/demo');
    await expect(page.getByText('Demo workspace')).toBeVisible();
    const homeRequest = page.waitForRequest(app + '/account');
    await page.goto(app);
    await homeRequest;
    await expectLanded(page);
    await expectSignedIn(page, 'first@example.test');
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
    await expect(page.getByRole('heading', { name: 'Let’s make it yours.' })).toBeVisible();
    await expectSignedIn(page, 'second@example.test');
    await expect(page.getByText('first@example.test')).toHaveCount(0);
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
      await expectLanded(target);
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
    await expect(page.getByRole('button', { name: 'Edit', exact: true })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Subject name' })).toHaveCount(0);
    await page.getByText('Import your notes', { exact: true }).click();
    await expect(page.getByRole('button', { name: 'Browse files', exact: true })).toBeVisible();
    await page.getByText('Import your notes', { exact: true }).click();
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
    await page.getByRole('button', { name: 'Add subject' }).click();
    const add = page.getByRole('dialog', { name: 'Add subject' });
    await add.getByRole('textbox', { name: 'Subject name' }).fill(second);
    await add.getByRole('button', { name: 'Create subject' }).click();
    await expect(page.locator('.subject-select').filter({ hasText: second })).toBeVisible();
    await expect(add).toHaveCount(0);
    // The subject page follows the demo: subject cards, one detail card, and Topics · Knowledge Map · Materials · Study tabs.
    await expect(page.getByRole('navigation', { name: 'Subject view' }).getByRole('link')).toHaveText(['Topics', 'Knowledge Map', 'Materials', 'Study']);
    await expect(page.getByRole('link', { name: 'Topics', exact: true })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('progressbar')).toHaveCount(0);
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    const edit = page.getByRole('dialog', { name: 'Edit subject' });
    await edit.getByLabel('Subject name').fill(first + ' revised');
    await edit.getByLabel('Subject colour').selectOption('mint');
    await edit.getByRole('button', { name: 'Save subject' }).click();
    await expect(page.getByRole('heading', { name: first + ' revised' })).toBeVisible();
    await page.getByText('Manage topics and relationships', { exact: true }).click();
    await page.getByRole('button', { name: 'Save relationship' }).click();
    await expect(page.getByText('Variables → Equations')).toBeVisible();
    await page.getByLabel('From topic').selectOption({ label: 'Equations' });
    await page.getByLabel('To topic').selectOption({ label: 'Variables' });
    await page.getByRole('button', { name: 'Save relationship' }).click();
    await expect(page.getByRole('main').getByRole('alert')).toContainText('conflict with your saved records');
    await page.getByRole('link', { name: 'Knowledge Map', exact: true }).click();
    await page.getByRole('button', { name: 'List', exact: true }).click();
    await page.getByRole('button', { name: 'Variables', exact: true }).click();
    await expect(page.locator('.graph-inspector').getByText('Not assessed', { exact: true })).toBeVisible();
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
    await page.getByLabel('Open study resources').getByRole('link', { name: 'Notes' }).click();
    // A manual topic has no linked source material, so generation is unavailable rather than invented.
    await expect(page.getByText('This topic has no linked learning material yet.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Generate notes' })).toHaveCount(0);
    await page.getByRole('button', { name: /Quiz/ }).click();
    // Quizzes use the same linked-material rule: nothing is generated for a topic without sources.
    await expect(page.getByText('to generate a quiz.', { exact: false })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Generate quiz' })).toHaveCount(0);
    if (screenshots) await page.screenshot({ path: screenshots + '/personal-study.png' });
    await page.getByRole('navigation', { name: 'Personal navigation' }).getByText('Calendar').click();
    await expect(page).toHaveURL(/\/account\/calendar/);
    await expect(page.getByRole('combobox', { name: 'Subject' })).toContainText(second);
    await page.getByRole('combobox', { name: 'Subject' }).selectOption({ label: first + ' revised' });
    if (screenshots) await page.screenshot({ path: screenshots + '/personal-calendar.png' });

    await page.getByRole('navigation', { name: 'Personal navigation' }).getByText('Subjects').click();
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    const paper = page.getByRole('dialog', { name: 'Edit subject' }).locator('.reading').filter({ hasText: 'Paper two' });
    await paper.getByText('Edit exam', { exact: true }).click();
    await paper.getByLabel('Exam title').fill('Paper two revised');
    await paper.getByRole('button', { name: 'Save exam' }).click();
    await expect(page.locator('.detail-card').getByText('Paper two revised · 12 Dec 2026', { exact: false })).toBeVisible();
    await page.getByText('Manage topics and relationships', { exact: true }).click();
    const topicCard = page.locator('.reading').filter({ has: page.locator('strong').filter({ hasText: /^Equations$/ }) });
    await topicCard.getByText('Edit topic', { exact: true }).click();
    await topicCard.getByLabel('Topic title').fill('Equations revised');
    await topicCard.getByRole('button', { name: 'Save topic' }).click();
    await expect(page.getByText('Variables → Equations revised', { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.locator('.detail-card').getByText('Paper two revised · 12 Dec 2026', { exact: false })).toBeVisible();
    await page.getByText('Manage topics and relationships', { exact: true }).click();
    await expect(page.getByText('Variables → Equations revised', { exact: true })).toBeVisible();
    const revisedTopic = page.locator('.reading').filter({ has: page.locator('strong').filter({ hasText: /^Equations revised$/ }) });
    await revisedTopic.locator('summary').filter({ hasText: /^Remove topic$/ }).click();
    await revisedTopic.getByLabel('Confirm this change').check();
    await revisedTopic.getByRole('button', { name: 'Remove topic' }).click();
    await expect(page.getByText('Variables → Equations revised', { exact: true })).toHaveCount(0);
    await expect(revisedTopic).toHaveCount(0);

    const secondLink = page.locator('.subject-select').filter({ hasText: second });
    const secondId = new URL((await secondLink.getAttribute('href'))!, app).searchParams.get('subject');
    await secondLink.click();
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    const stale = page.getByRole('dialog', { name: 'Edit subject' });
    const headers = { Authorization: 'Bearer ' + session(accounts[0]).access_token };
    const archive = await page.request.patch(auth + '/rest/v1/subjects?id=eq.' + secondId, {
      headers, data: { archived_at: new Date().toISOString() },
    });
    expect(archive.ok()).toBe(true);
    await stale.getByLabel('Subject name').fill('Stale edit');
    await stale.getByRole('button', { name: 'Save subject' }).click();
    await expect(page.getByRole('main').getByRole('alert')).toContainText('This record is no longer available');
    await page.reload();
    await expect(page.locator('.subject-select').filter({ hasText: second })).toHaveCount(0);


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
      await expect(mobile).toHaveURL(app + '/login?notice=required&next=%2Faccount%2Fsubjects');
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
    // Setup is unfinished and there are no subjects, so sign-in resumes setup at the saved step.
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

  test('manages private materials with page references, retry, deduplication and account isolation', async ({ page, browser, request }) => {
    test.skip(!localDatabase, 'Requires disposable PostgreSQL/PostgREST and the Storage HTTP fixture.');
    test.setTimeout(90_000);
    const signIn = async (target: typeof page, email: string) => {
      await target.goto(app + '/login');
      await target.getByLabel('Email address').fill(email);
      await target.getByLabel('Password', { exact: true }).fill('password-test');
      await target.getByRole('button', { name: 'Sign in' }).click();
      await expectLanded(target);
    };
    await signIn(page, accounts[0].email);
    await page.goto(app + '/account/subjects');
    await page.getByRole('button', { name: 'Add subject' }).click();
    const create = page.getByRole('dialog', { name: 'Add subject' });
    await create.getByLabel('Subject name').fill('Materials laboratory');
    await create.getByRole('button', { name: 'Create subject' }).click();
    const subjectLink = page.locator('.subject-select').filter({ hasText: 'Materials laboratory' });
    await expect(subjectLink).toBeVisible();
    const subjectUrl = new URL((await subjectLink.getAttribute('href'))!, app);
    const subject = subjectUrl.searchParams.get('subject');
    await page.goto(subjectUrl.href + '&tab=materials');
    expect(subject).toBeTruthy();
    const endpoint = app + '/account/materials/api?subject=' + subject;
    expect((await request.get(endpoint)).status()).toBe(401);
    const section = page.locator('#materials');
    await expect(section.getByText('No materials saved for Materials laboratory yet.')).toBeVisible();

    const files = section.getByLabel('Browse learning material files');
    const pdf = { name: 'Water cycle.pdf', mimeType: 'application/pdf', buffer: samplePdf([
      'Water evaporates from the surface of a liquid.',
      'Condensation forms droplets as water vapour cools.',
    ]) };
    const txt = { name: 'Lab notes.txt', mimeType: 'text/plain', buffer: Buffer.from('Lab notes\n\nWater evaporates.') };
    await files.setInputFiles([pdf, txt]);
    await expect(section.getByText('Ready for analysis')).toHaveCount(2);
    await files.setInputFiles(pdf);
    await expect(section.getByText('An existing copy was reused.')).toBeVisible();
    await expect(section.getByText('Ready for analysis')).toHaveCount(2);

    await section.getByRole('button', { name: 'Paste text' }).click();
    const paste = page.getByRole('dialog');
    await paste.getByLabel('Title').fill('Pasted glossary');
    await paste.getByLabel('Study text').fill('Evaporation\n\nA liquid changes into a gas at its surface.');
    if (process.env.MATERIAL_SCREENSHOTS) await paste.screenshot({ path: process.env.MATERIAL_SCREENSHOTS + '/paste.png' });
    await paste.getByRole('button', { name: 'Save and prepare text' }).click();
    await expect(section.getByText('Ready for analysis')).toHaveCount(3);

    const bad = { name: 'Scanned.pdf', mimeType: 'application/pdf', buffer: samplePdf([null]) };
    await files.setInputFiles(bad);
    await expect(section.getByText('Unsupported or insufficient text')).toBeVisible();
    await expect(section.getByText(/OCR is unavailable/)).toBeVisible();
    const wrong = await page.request.post(endpoint + '&action=upload', {
      headers: { Origin: app, 'Content-Type': 'image/png', 'X-Material-Name': 'Wrong.txt' }, data: 'Looks like text.',
    });
    expect(wrong.status()).toBe(415);
    const oversized = await page.request.post(endpoint + '&action=upload', {
      headers: { Origin: app, 'Content-Type': 'text/plain', 'X-Material-Name': 'Large.txt' }, data: Buffer.alloc(3145729, 65),
    });
    expect(oversized.status()).toBe(413);

    failMaterialDownload = true;
    await files.setInputFiles({ ...txt, name: 'Recoverable.txt', buffer: Buffer.from('A second laboratory example.') });
    const recoverable = section.getByRole('listitem').filter({ hasText: 'Recoverable.txt' });
    await expect(recoverable.getByText('Processing failed')).toBeVisible();
    if (process.env.MATERIAL_SCREENSHOTS) await section.screenshot({ path: process.env.MATERIAL_SCREENSHOTS + '/states.png' });
    await recoverable.locator('summary').click();
    await recoverable.getByRole('button', { name: 'Retry extraction' }).click();
    await expect(recoverable.getByText('Ready for analysis')).toBeVisible();
    await page.reload();
    await expect(section.getByText('Ready for analysis')).toHaveCount(4);
    if (process.env.MATERIAL_SCREENSHOTS) await section.screenshot({ path: process.env.MATERIAL_SCREENSHOTS + '/materials.png' });

    const row = section.getByRole('listitem').filter({ hasText: 'Water cycle.pdf' });
    await row.locator('summary').click();
    await row.getByRole('button', { name: 'View extracted text' }).click();
    const preview = page.getByRole('dialog');
    await expect(preview.getByText('Page 1')).toBeVisible();
    await preview.getByRole('button', { name: 'Next' }).click();
    await expect(preview.getByText('Page 2')).toBeVisible();
    await expect(preview.getByText(/Condensation forms droplets/)).toBeVisible();
    if (process.env.MATERIAL_SCREENSHOTS) await preview.screenshot({ path: process.env.MATERIAL_SCREENSHOTS + '/preview.png' });
    await page.keyboard.press('Escape');
    const link = await row.getByRole('link', { name: 'Download original', includeHidden: true }).getAttribute('href');
    const original = await page.request.get(new URL(link!, app).href);
    expect(original.status()).toBe(200);
    expect(original.headers()['content-disposition']).toContain('attachment');
    expect(await original.body()).toEqual(pdf.buffer);
    const other = await browser.newPage();
    try {
      await signIn(other, accounts[1].email);
      expect((await other.request.get(new URL(link!, app).href)).status()).toBe(404);
    } finally { await other.close(); }

    await row.getByRole('button', { name: 'Rename', exact: true }).click();
    await page.getByRole('dialog').getByLabel('Title').fill('Oceans and rainfall');
    await page.getByRole('button', { name: 'Save title' }).click();
    const renamed = section.getByRole('listitem').filter({ hasText: 'Oceans and rainfall' });
    await expect(renamed).toBeVisible();
    if ((await renamed.locator('details').getAttribute('open')) === null) await renamed.locator('summary').click();
    await renamed.getByRole('button', { name: 'Delete material' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete material' }).click();
    await expect(renamed).toHaveCount(0);
    expect((await page.request.get(new URL(link!, app).href)).status()).toBe(404);
    expect([...materialObjects.values()].some(bytes => bytes.equals(pdf.buffer))).toBe(false);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(section.getByRole('button', { name: 'Browse files' })).toBeVisible();
    expect(await section.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
    if (process.env.MATERIAL_SCREENSHOTS) await section.screenshot({ path: process.env.MATERIAL_SCREENSHOTS + '/materials-mobile.png' });
  });

  test('reviews a mocked multi-document analysis and confirms it into the personal map', async ({ page, browser }) => {
    test.skip(!localDatabase || process.env.STUDYSPACE_TEST_ANALYSIS !== '1', 'Requires the disposable database and mocked inference fixture.');
    test.setTimeout(65_000);
    async function signIn(target: typeof page, email: string) {
      await target.goto(app + '/login');
      await target.getByLabel('Email address').fill(email);
      await target.getByLabel('Password', { exact: true }).fill('password-test');
      await target.getByRole('button', { name: 'Sign in' }).click();
      await expectLanded(target);
    }
    await signIn(page, accounts[0].email);
    await page.goto(app + '/account/subjects');
    await page.getByRole('button', { name: 'Add subject' }).click();
    const create = page.getByRole('dialog', { name: 'Add subject' });
    await create.getByLabel('Subject name').fill('Water cycle review');
    await create.getByRole('button', { name: 'Create subject' }).click();
    const subjectLink = page.locator('.subject-select').filter({ hasText: 'Water cycle review' });
    await expect(subjectLink).toBeVisible();
    const url = new URL((await subjectLink.getAttribute('href'))!, app);
    const subject = url.searchParams.get('subject');
    const headers = { Authorization: 'Bearer ' + session(accounts[0]).access_token };
    const manual = await page.request.post(auth + '/rest/v1/topics', {
      headers: { ...headers, Prefer: 'return=representation' }, data: {
        subject_id: subject, title: 'Evaporation basics', summary: 'My manual explanation',
      },
    });
    expect(manual.status()).toBe(201);
    const [original] = await manual.json();
    expect((await page.request.patch(auth + '/rest/v1/topics?id=eq.' + original.id, {
      headers, data: { position_x: 420, position_y: 260 },
    })).ok()).toBe(true);
    await page.goto(url.href + '&tab=materials');
    const documents = page.locator('#materials');
    await expect(documents.getByText('No materials saved for Water cycle review yet.')).toBeVisible();
    await documents.getByLabel('Browse learning material files').setInputFiles([
      { name: 'Evaporation.txt', mimeType: 'text/plain', buffer: Buffer.from('Evaporation happens at the surface of a liquid.') },
      { name: 'Rainfall.txt', mimeType: 'text/plain', buffer: Buffer.from('Rainfall happens when water droplets fall from clouds.') },
    ]);
    await expect(documents.getByText('Ready for analysis')).toHaveCount(2);
    analysisHistoryError = 'PGRST205';
    await page.getByRole('button', { name: 'Analyse materials' }).click();
    const analysis = page.locator('.material-analysis');
    try {
      await expect(analysis.getByRole('alert')).toContainText('topic analysis database setup is missing');
      await expect(analysis.getByRole('button', { name: 'Analyse selected materials' })).toBeDisabled();
      analysisHistoryError = '42501';
      await analysis.getByRole('button', { name: 'Retry loading history' }).click();
      await expect(analysis.getByRole('alert')).toContainText('This session cannot access topic analysis records.');
      await expect(analysis.getByText('Private fixture database detail')).toHaveCount(0);
    } finally {
      analysisHistoryError = null;
    }
    await analysis.getByRole('button', { name: 'Retry loading history' }).click();
    await expect(analysis.getByText('No analyses yet. Your saved reviews will appear here.')).toBeVisible();
    await analysis.getByRole('checkbox', { name: 'Evaporation.txt' }).check();
    await analysis.getByRole('checkbox', { name: 'Rainfall.txt' }).check();
    const screenshots = process.env.ANALYSIS_SCREENSHOTS;
    const captureStyle = '.workspace { height: auto !important; min-height: 100vh; overflow: visible !important } .scroll-area { overflow: visible !important }';
    if (screenshots) await analysis.screenshot({ path: screenshots + '/selection.png', style: captureStyle });
    await analysis.getByRole('button', { name: 'Analyse selected materials' }).click();
    await expect(analysis.getByText('2 suggested topics from 2 documents')).toBeVisible();
    expect(await analysis.getByText('Possible match', { exact: false }).count()).toBe(1);
    if (screenshots) {
      await analysis.locator('.topic-review').screenshot({ path: screenshots + '/review.png', style: captureStyle });
      const desktop = page.viewportSize()!;
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(analysis.locator('.topic-review')).toBeVisible();
      expect(await analysis.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
      await analysis.locator('.topic-review').screenshot({ path: screenshots + '/review-mobile.png', style: captureStyle });
      await page.setViewportSize(desktop);
    }

    const runsResponse = await page.request.get(app + '/account/materials/analysis?subject=' + subject);
    const { runs } = await runsResponse.json();
    expect(runs).toHaveLength(1);
    const materialResponse = await page.request.get(app + '/account/materials/api?subject=' + subject);
    const { documents: analyzedDocuments } = await materialResponse.json();
    const reused = await page.request.post(app + '/account/materials/analysis?subject=' + subject + '&action=analyse', {
      headers: { Origin: app }, data: { documents: analyzedDocuments.map((item: { id: string }) => item.id), repeat: false },
    });
    expect(reused.status()).toBe(200);
    expect(await reused.json()).toEqual({ id: runs[0].id });
    const other = await browser.newPage();
    try {
      await signIn(other, accounts[1].email);
      expect((await other.request.get(app + '/account/materials/analysis?subject=' + subject + '&run=' + runs[0].id)).status()).toBe(404);
    } finally { await other.close(); }

    await page.reload();
    await page.getByRole('button', { name: 'Analyse materials' }).click();
    await analysis.getByRole('button', { name: 'Show review' }).click();
    await analysis.getByText('Edit suggestion or merge', { exact: true }).last().click();
    await analysis.getByLabel('Edit title for Rainfall formation').fill('Rainfall and clouds');
    await analysis.getByText('Suggested relationships (1)').click();
    await expect(analysis.getByText('Both describe the water cycle.')).toBeVisible();
    if (screenshots) await analysis.getByText('Suggested relationships (1)').locator('..').screenshot({ path: screenshots + '/relationships.png', style: captureStyle });
    await analysis.getByRole('button', { name: /^Confirm \d+ topics?$/ }).click();
    await expect(analysis.getByText('Confirmed · 2 documents')).toBeVisible();
    await page.getByRole('link', { name: 'Knowledge Map', exact: true }).click();
    const map = page.locator('#knowledge-map');
    await expect(map.getByText('Rainfall and clouds', { exact: true })).toBeVisible();
    if (screenshots) await map.screenshot({ path: screenshots + '/knowledge-map.png', style: captureStyle });
    await map.getByRole('button', { name: 'List', exact: true }).click();
    await map.getByRole('button', { name: 'Rainfall and clouds' }).click();
    await expect(map.getByRole('link', { name: 'Rainfall.txt · Section 1' })).toBeVisible();
    const stored = await page.request.get(auth + '/rest/v1/topics?id=eq.' + original.id, { headers });
    const [retained] = await stored.json();
    expect(retained).toMatchObject({ summary: 'My manual explanation', position_x: 420, position_y: 260 });

  });

});
