import { AuthPage } from '@/components/account/auth-page';
import { safeReturnPath } from '@/lib/account-auth';

export default async function Login({ searchParams }: { searchParams: Promise<{ notice?: string; next?: string }> }) {
  const { notice, next } = await searchParams;
  return <AuthPage mode="login" notice={notice} next={safeReturnPath(next) ?? undefined} />;
}
