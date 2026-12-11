import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { authOrigin, returnPathHeader } from '@/lib/account-auth';
import { supabaseConfig } from '@/lib/supabase/config';

export async function proxy(request: NextRequest) {
  // Forward the requested page so a signed-out visitor can return to it after signing in (validated on use).
  const forward = () => {
    const headers = new Headers(request.headers);
    headers.set(returnPathHeader, request.nextUrl.pathname + request.nextUrl.search);
    return NextResponse.next({ request: { headers } });
  };
  let response = forward();
  const config = supabaseConfig();
  if (config) {
    const supabase = createServerClient(config.url, config.key, {
      cookieOptions: { httpOnly: true, secure: authOrigin()?.startsWith('https:') },
      global: { fetch: (input, init) => fetch(input, { ...init, cache: 'no-store' }) },
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(values, headers) {
          values.forEach(({ name, value }) => request.cookies.set(name, value));
          response = forward();
          values.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
          for (const [key, value] of Object.entries(headers ?? {})) response.headers.set(key, value);
        },
      },
    });
    await supabase.auth.getClaims();
  }
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

export const config = { matcher: ['/', '/account/:path*', '/reset-password'] };
