const loopback = new Set(['localhost', '127.0.0.1', '[::1]']);

export function validatedOrigin(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value.trim());
    const validProtocol = url.protocol === 'https:' || (url.protocol === 'http:' && loopback.has(url.hostname));
    return validProtocol && !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash ? url.origin : null;
  } catch {
    return null;
  }
}

export function supabaseConfig(url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
  const origin = validatedOrigin(url);
  const publishableKey = key?.trim();
  return origin && publishableKey && /^sb_publishable_[A-Za-z0-9_-]+$/.test(publishableKey) ? { url: origin, key: publishableKey } : null;
}
