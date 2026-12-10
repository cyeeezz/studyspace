import { NextResponse, type NextRequest } from 'next/server';
import { authOrigin, confirmationInput, recoveryCookie } from '@/lib/account-auth';
import { createServerSupabase } from '@/lib/supabase/server';

export async function GET(request: NextRequest) {
  const origin = authOrigin();
  const respond = (path: string) => new NextResponse(null, {
    status: 303,
    headers: { Location: path, 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' },
  });
  const input = confirmationInput(request.nextUrl.searchParams);
  if (!origin || !input) return respond('/login?notice=expired');

  const client = await createServerSupabase();
  if (!client) return respond('/login?notice=unavailable');

  const { data, error } = input.kind === 'code'
    ? await client.auth.exchangeCodeForSession(input.code, input.flowId ? { flowId: input.flowId } : undefined)
    : await client.auth.verifyOtp({ token_hash: input.token_hash, type: input.type }).then(result => ({
      ...result, data: { ...result.data, redirectType: input.type },
    }));

  if (error?.code === 'pkce_code_verifier_not_found') return respond('/login?notice=email-browser');
  if (error && (!error.status || error.status >= 500)) return respond('/login?notice=connection');
  if (error || !data.session || !data.user) return respond('/login?notice=expired');

  // PKCE's recovery marker is read from the SDK verifier, never from URL parameters.
  const isRecovery = 'redirectType' in data && data.redirectType === 'recovery';
  const response = respond(isRecovery ? '/reset-password' : '/account');
  if (isRecovery) {
    response.cookies.set(recoveryCookie, data.user.id, { httpOnly: true, sameSite: 'lax', secure: origin.startsWith('https:'), path: '/', maxAge: 600 });
  } else {
    response.cookies.delete(recoveryCookie);
  }
  return response;
}
