'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BookOpen, BookOpenCheck, CalendarDays, Compass, GraduationCap, House, LibraryBig, UserRound } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { ProductTour } from './product-tour';

const navigation = [
  { href: '/demo', label: 'Home', Icon: House }, { href: '/study', label: 'Study', Icon: BookOpen },
  { href: '/subjects', label: 'Subjects', Icon: LibraryBig }, { href: '/calendar', label: 'Calendar', Icon: CalendarDays },
  { href: '/profile', label: 'Profile', Icon: UserRound },
];
type HeaderLink = { href: string; label: string; Icon: typeof UserRound };
// One header layout for both workspaces: a coloured workspace indicator, compact icon actions (labels hide on small
// screens) and a circular avatar leading to that workspace's Profile. Only the destinations and initials differ.
function HeaderActions({ tag, links, avatar }: { tag: string; links: HeaderLink[]; avatar: { href: string; initials: string; label: string } }) {
  return <div className="row header-actions"><span className="demo-tag"><span /> {tag}</span>
    {links.map(({ href, label, Icon }) => <Link key={href} className="onboarding-link" href={href} aria-label={label}><Icon size={17} /> <span>{label}</span></Link>)}
    <Link className="avatar" href={avatar.href} aria-label={avatar.label}>{avatar.initials}</Link></div>;
}

export function Shell({ children, personal = false, initials, tourAccount }: { children: ReactNode; personal?: boolean; initials?: string; tourAccount?: string }) {
  const path = usePathname();
  const scrollArea = useRef<HTMLDivElement>(null);
  useEffect(() => { scrollArea.current?.scrollTo(0, 0); }, [path]);
  const links = personal ? navigation.map(item => ({ ...item, href: item.href === '/demo' ? '/account' : '/account' + item.href })) : navigation;
  const active = links.findIndex(item => item.href === path);
  const tourScope = personal ? tourAccount && `account:${tourAccount}` : 'demo';
  return <>
    <a className="skip" href="#main">Skip to content</a>
    <header className="header"><div className="header-inner"><Link href={personal ? "/account" : "/demo"} className="wordmark"><span className="brand-icon"><BookOpenCheck size={20} /></span> Studyspace</Link><div className="row tour-header"><HeaderActions {...(personal
      ? { tag: 'Personal workspace', links: [{ href: '/demo', label: 'Explore demo', Icon: Compass }], avatar: { href: '/account/profile', initials: initials ?? '?', label: 'Your profile' } }
      : { tag: 'Demo workspace', links: [{ href: '/onboarding', label: 'Setup preview', Icon: GraduationCap }, { href: '/welcome', label: 'Account', Icon: UserRound }], avatar: { href: '/profile', initials: 'MC', label: 'Maya’s demo profile' } })} />
      {tourScope && <ProductTour key={tourScope} scope={tourScope} personal={personal} path={path} />}
    </div></div></header>
    <div className="scroll-area" ref={scrollArea}><main id="main" className="main" data-route={path} tabIndex={-1}>{children}</main></div>
    <footer className="dock-area"><nav className="dock glass" aria-label={personal ? "Personal navigation" : "Primary navigation"}>{active >= 0 && <span className="dock-indicator" style={{ transform: `translateX(${active * 100}%)` }} />}{links.map(({ href, label, Icon }) => <Link key={href} href={href} data-tour-nav={label} aria-current={path === href ? 'page' : undefined}><Icon size={21} strokeWidth={1.8} /><span>{label}</span></Link>)}</nav></footer>
  </>;
}
