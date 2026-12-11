import { authOrigin } from '../account-auth';

const cloudLoopback = 'http://127.0.0.1:3000';

export function permitsMaterialMutation(request: Request): boolean {
  const origin = request.headers.get('origin');
  const url = new URL(request.url);
  if (origin === (authOrigin() ?? url.origin)) return true;

  return process.env.STUDYSPACE_ALLOW_CLOUD_LOOPBACK === '1'
    && origin === cloudLoopback
    && url.protocol === 'http:'
    && request.headers.get('host') === '127.0.0.1:3000';
}
