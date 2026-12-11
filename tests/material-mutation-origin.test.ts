import { afterEach, expect, it, vi } from 'vitest';
import { permitsMaterialMutation } from '../src/lib/materials/mutation-origin';

afterEach(() => vi.unstubAllEnvs());

it('retains the configured preview origin and opts in only to exact Cloud loopback requests', () => {
  const preview = 'https://preview.example.com';
  const local = 'http://127.0.0.1:3000';
  const post = (url: string, origin: string, host = new URL(url).host) =>
    new Request(url + '/account/materials/analysis', { method: 'POST', headers: { Origin: origin, Host: host } });
  vi.stubEnv('STUDYSPACE_AUTH_ORIGIN', preview);
  vi.stubEnv('STUDYSPACE_ALLOW_CLOUD_LOOPBACK', '0');
  expect(permitsMaterialMutation(post(preview, preview))).toBe(true);
  expect(permitsMaterialMutation(post(local, local))).toBe(false);
  vi.stubEnv('STUDYSPACE_ALLOW_CLOUD_LOOPBACK', '1');
  expect(permitsMaterialMutation(post(local, local))).toBe(true);
  expect(permitsMaterialMutation(post('http://0.0.0.0:3000', local, '127.0.0.1:3000'))).toBe(true);
  expect(permitsMaterialMutation(post(preview, local))).toBe(false);
  expect(permitsMaterialMutation(post(local, local, 'preview.example.com'))).toBe(false);
  expect(permitsMaterialMutation(post(local, 'https://unrelated.example.com'))).toBe(false);
  expect(permitsMaterialMutation(post(local, 'null'))).toBe(false);
});
