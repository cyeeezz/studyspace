'use client';

import { CircleHelp } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';

const preferenceChanged = 'studyspace-tour-preference';
const steps = [
  { title: 'Bring your materials', path: '/subjects', nav: 'Subjects', tab: 'Materials',
    text: 'Studyspace helps turn your materials and practice into a manageable revision plan. Open Subjects to organise topics and exams, then choose Materials.' },
  { title: 'Find your next session', path: '/demo', nav: 'Home', target: '.study-spotlight',
    text: 'Home explains why a session is worth doing next. Recommendations use available study time and, when available, exam dates and evidence from practice.' },
  { title: 'Practise your way', path: '/study', nav: 'Study', target: '[aria-label="Study mode"]',
    text: 'Review notes, recall with flashcards or check your understanding with quizzes. Follow the plan in Guided study or choose your own topic in Free study.' },
  { title: 'Understand your progress', path: '/subjects', nav: 'Subjects', tab: 'Knowledge Map',
    text: 'Open Knowledge Map to see how topics connect. Estimated mastery uses eligible marked practice. Topics without evidence stay unassessed.' },
  { title: 'Make the plan yours', path: '/calendar', nav: 'Calendar', target: '#main h1',
    text: 'Calendar shows your study sessions and exams. The plan works around available minutes and rest days, and you can move sessions when plans change.' },
];

function subscribe(listener: () => void) {
  window.addEventListener('storage', listener);
  window.addEventListener(preferenceChanged, listener);
  return () => {
    window.removeEventListener('storage', listener);
    window.removeEventListener(preferenceChanged, listener);
  };
}

export function ProductTour({ scope, personal, path }: { scope: string; personal: boolean; path: string }) {
  const router = useRouter();
  const key = `studyspace:tour:v1:${scope}`;
  const preference = useSyncExternalStore(subscribe, () => {
    try { return localStorage.getItem(key) ?? 'new'; } catch { return 'unavailable'; }
  }, () => 'loading');
  const [position, setPosition] = useState<number | null>(null);
  const [dockTarget, setDockTarget] = useState(true);
  const activeIndex = position ?? (preference === 'new' ? 0 : -1);
  const step = steps[activeIndex];
  const destination = step && (personal ? (step.path === '/demo' ? '/account' : '/account' + step.path) : step.path);
  const title = useRef<HTMLHeadingElement>(null);
  const help = useRef<HTMLButtonElement>(null);
  const movedFocus = useRef(false);
  const dismiss = useCallback((result: 'dismissed' | 'complete') => {
    setPosition(-1);
    try {
      localStorage.setItem(key, result);
      window.dispatchEvent(new Event(preferenceChanged));
    } catch { /* The manual tour still works when browser storage is unavailable. */ }
    if (document.activeElement?.closest('.product-tour')) help.current?.focus();
    movedFocus.current = false;
  }, [key]);

  useEffect(() => {
    if (!step) return;
    function onEscape(event: KeyboardEvent) {
      if (event.key === 'Escape' && !event.defaultPrevented && !document.querySelector('dialog[open]')) dismiss('dismissed');
    }
    window.addEventListener('keydown', onEscape);
    return () => window.removeEventListener('keydown', onEscape);
  }, [step, dismiss]);

  useEffect(() => {
    if (!step) return;
    let highlighted: HTMLElement | undefined;
    const main = document.getElementById('main');
    const highlight = () => {
      const tab = step.tab && Array.from(main?.querySelectorAll<HTMLElement>('[aria-label="Subject view"] :is(button, a)') ?? [])
        .find(item => item.textContent?.trim() === step.tab);
      const content = path === destination && (tab || (step.target && main?.querySelector<HTMLElement>(step.target)));
      const target = content || document.querySelector<HTMLElement>(`[data-tour-nav="${step.nav}"]`) || undefined;
      if (!target || target === highlighted) return;
      highlighted?.removeAttribute('data-tour-highlight');
      highlighted = target;
      target.setAttribute('data-tour-highlight', '');
      setDockTarget(!content);
      if (content) target.scrollIntoView({ block: 'start', inline: 'nearest' });
    };
    // Run after Shell's route scroll reset, and retry when streamed page content arrives.
    const frame = requestAnimationFrame(highlight);
    const observer = new MutationObserver(highlight);
    if (main) observer.observe(main, { childList: true, subtree: true });
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      highlighted?.removeAttribute('data-tour-highlight');
    };
  }, [step, path, destination]);

  useEffect(() => {
    if (step && movedFocus.current) title.current?.focus();
  }, [step]);

  function go(index: number) {
    const next = steps[index].path;
    movedFocus.current = true;
    setPosition(index);
    router.push(personal ? (next === '/demo' ? '/account' : '/account' + next) : next);
    title.current?.focus();
  }

  return <>
    <button ref={help} type="button" className="icon-button tour-help" aria-label="Start product tour" title="Start product tour" onClick={() => go(0)}><CircleHelp size={18} aria-hidden="true" /></button>
    {step && <section className="card product-tour" data-placement={dockTarget ? 'top' : 'bottom'} role="region" aria-labelledby="tour-title">
      <div className="row spread wrap"><small>Product tour · {activeIndex + 1} of {steps.length}</small>
        <button type="button" className="text-link" onClick={() => dismiss('dismissed')}>Skip tour</button></div>
      <h2 id="tour-title" ref={title} tabIndex={-1}>{step.title}</h2>
      <p>{step.text}</p>
      {!personal && activeIndex === 0 && <p>The demo uses sample materials. It remembers selected filenames in this browser without reading or uploading files.</p>}
      <div className="row spread wrap">
        <button type="button" className="button" disabled={activeIndex === 0} onClick={() => go(activeIndex - 1)}>Back</button>
        {activeIndex === 0 && path !== destination && <button type="button" className="button" onClick={() => go(0)}>Show Subjects</button>}
        <button type="button" className="button primary" onClick={() => activeIndex === steps.length - 1 ? dismiss('complete') : go(activeIndex + 1)}>
          {activeIndex === steps.length - 1 ? 'Finish tour' : 'Next'}
        </button>
      </div>
    </section>}
  </>;
}
