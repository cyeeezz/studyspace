import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { AuthPage } from '@/components/account/auth-page';
import { requireAccount } from '@/lib/account-identity';
import { recoveryCookie } from '@/lib/account-auth';

export default async function ResetPassword() {
  const { user } = await requireAccount();
  if ((await cookies()).get(recoveryCookie)?.value !== user.id) redirect('/forgot-password');
  return <AuthPage mode="reset" />;
}
