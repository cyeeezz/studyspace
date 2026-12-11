'use client';

import Link from 'next/link';
import { useEffect, useRef, type KeyboardEvent } from 'react';
import type { Colour } from '@/lib/demo';

export type SubjectTabItem = { id: string; name: string; colour: Colour; href?: string };

// One horizontally scrolling row of subjects, shared by the demo (buttons over browser-local state) and the personal
// workspace (links that keep the subject in the URL). Arrow keys, Home and End move between tabs.
export function SubjectTabs({ subjects, value, onSelect }: { subjects: SubjectTabItem[]; value: string; onSelect?: (id: string) => void }) {
  const list = useRef<HTMLElement>(null);
  useEffect(() => {
    // Scroll only the tab strip (scrollIntoView would also move the page frame).
    const strip = list.current;
    const tab = strip?.querySelector<HTMLElement>('[data-current="true"]');
    if (!strip || !tab) return;
    const left = tab.offsetLeft - strip.offsetLeft;
    if (left < strip.scrollLeft || left + tab.offsetWidth > strip.scrollLeft + strip.clientWidth) strip.scrollLeft = left - 8;
  }, [value]);
  if (!subjects.length) return null;
  function move(event: KeyboardEvent<HTMLElement>) {
    const tabs = [...(list.current?.querySelectorAll<HTMLElement>('.subject-tab') ?? [])];
    const index = tabs.indexOf(document.activeElement as HTMLElement);
    if (index < 0) return;
    const next = event.key === 'ArrowRight' ? index + 1 : event.key === 'ArrowLeft' ? index - 1 : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : -1;
    if (next < 0 || next >= tabs.length) return;
    event.preventDefault();
    tabs[next].focus();
  }
  return <nav className="subject-tabs" aria-label="Subjects" ref={list} onKeyDown={move}>
    {subjects.map(subject => {
      const current = subject.id === value;
      const content = <><span className="subject-tab-dot" aria-hidden="true" />{subject.name}</>;
      return subject.href
        ? <Link key={subject.id} className={`subject-tab tone-${subject.colour}`} href={subject.href} aria-current={current ? 'page' : undefined} data-current={current}>{content}</Link>
        : <button key={subject.id} type="button" className={`subject-tab tone-${subject.colour}`} aria-pressed={current} data-current={current} onClick={() => onSelect?.(subject.id)}>{content}</button>;
    })}
  </nav>;
}
