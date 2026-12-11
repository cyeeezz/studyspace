import { Welcome } from '@/components/account/welcome';

export default async function WelcomePage({ searchParams }: { searchParams: Promise<{ signedOut?: string }> }) {
  const { signedOut } = await searchParams;
  return <Welcome signedOut={signedOut === '1'} />;
}
