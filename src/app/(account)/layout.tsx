import Link from 'next/link';
import { BookOpenCheck } from 'lucide-react';
import { AccountAppearance } from '@/components/account/account-appearance';
import './entry.css';

export const dynamic = 'force-dynamic';

export default function AccountLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <AccountAppearance>
    <a className="skip" href="#main">Skip to content</a>
    <header className="header"><div className="header-inner">
      <Link href="/welcome" className="wordmark"><span className="brand-icon"><BookOpenCheck size={20} /></span> Studyspace</Link>
      <Link href="/demo" className="button small account-header-demo">Explore demo</Link>
    </div></header>
    <div className="scroll-area"><main className="main account-main" id="main">{children}</main></div>
  </AccountAppearance>;
}
