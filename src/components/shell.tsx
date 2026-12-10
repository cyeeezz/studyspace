'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BookOpen, BookOpenCheck, CalendarDays, GraduationCap, House, LibraryBig, UserRound } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';

const navigation = [
  { href: '/', label: 'Home', Icon: House }, { href: '/study', label: 'Study', Icon: BookOpen },
  { href: '/subjects', label: 'Subjects', Icon: LibraryBig }, { href: '/calendar', label: 'Calendar', Icon: CalendarDays },
  { href: '/profile', label: 'Profile', Icon: UserRound },
];
export function Shell({ children, personal = false }: { children: ReactNode; personal?: boolean }) {
  const path = usePathname();
  const scrollArea = useRef<HTMLDivElement>(null);
  useEffect(() => { scrollArea.current?.scrollTo(0, 0); }, [path]);
  const links = personal ? navigation.map(item => ({ ...item, href: item.href === '/' ? '/account' : '/account' + item.href })) : navigation;
  const active = links.findIndex(item => item.href === path);
  return <>
    <a className="skip" href="#main">Skip to content</a>
    <header className="header"><div className="header-inner"><Link href={personal ? "/account" : "/"} className="wordmark"><span className="brand-icon"><BookOpenCheck size={20} /></span> Studyspace</Link>{personal ? <div className="row header-actions"><span className="demo-tag">Personal workspace</span><Link className="button small" href="/">Explore demo</Link></div> : <div className="row header-actions"><span className="demo-tag"><span /> Demo workspace</span><Link className="onboarding-link" href="/onboarding" aria-label="Setup preview"><GraduationCap size={17} /> <span>Setup preview</span></Link><Link className="onboarding-link" href="/welcome" aria-label="Account options"><UserRound size={17} /> <span>Account</span></Link><Link className="avatar" href="/profile" aria-label="Maya’s demo profile">MC</Link></div>}</div></header>
    <div className="scroll-area" ref={scrollArea}><main id="main" className="main" data-route={path} tabIndex={-1}>{children}</main></div>
    <footer className="dock-area"><nav className="dock glass" aria-label={personal ? "Personal navigation" : "Primary navigation"}>{active >= 0 && <span className="dock-indicator" style={{ transform: `translateX(${active * 100}%)` }} />}{links.map(({ href, label, Icon }) => <Link key={href} href={href} aria-current={path === href ? 'page' : undefined}><Icon size={21} strokeWidth={1.8} /><span>{label}</span></Link>)}</nav></footer>
  </>;
}
