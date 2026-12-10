import { AuthPage } from '@/components/account/auth-page';

export default async function Login({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  return <AuthPage mode="login" notice={(await searchParams).notice} />;
}
