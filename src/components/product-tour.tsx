'use client';

import { CircleHelp, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { featureTours, readTourPreferences, tourKey, type TourPreferences, type TourStep } from '@/lib/product-tours';
import { walkthrough } from '@/lib/product-walkthrough';

const changed = 'studyspace-tour-preference';
function subscribe(listener: () => void) {
  window.addEventListener('storage', listener);
  window.addEventListener(changed, listener);
  return () => { window.removeEventListener('storage', listener); window.removeEventListener(changed, listener); };
}
function visible(element: HTMLElement) {
  return element.checkVisibility({ checkVisibilityCSS: true }) && !!element.getClientRects().length && !element.matches(':disabled, [aria-disabled="true"]');
}
function targetFor(step: TourStep, root: Element) {
  return Array.from(root.querySelectorAll<HTMLElement>(step.selector)).find(element =>
    !element.closest('[data-tour-ui]') && visible(element) && (!step.match || new RegExp(step.match, 'i').test(element.textContent?.trim() ?? '')));
}
type Found = { step: TourStep; target: HTMLElement };
type Context = { id: string; found: Found[]; host: HTMLElement; route: string };

function contextId(path: string, root: Element, preferences: TourPreferences): string {
  const has = (selector: string) => Array.from(root.querySelectorAll<HTMLElement>(selector)).some(visible);
  if (root.matches('dialog')) {
    if (has('input[name="date"]')) return 'move';
    if (has('.routine-days')) return 'routine';
    if (has('textarea') && /paste/i.test(root.getAttribute('aria-label') ?? '')) return 'paste';
    if (has('input[name="name"]')) return 'subject-form';
    return ''; // Pause behind unknown modals, including destructive confirmations.
  }
  if (has('.topic-review')) return 'review';
  if (has('.analysis-toggle[aria-expanded="true"]')) return 'analysis';
  if (path.endsWith('/onboarding')) {
    if (has('.materials-drop')) return 'materials';
    return 'setup-' + (root.querySelector('[data-setup-stage]')?.getAttribute('data-setup-stage') ?? '1');
  }
  if (path.endsWith('/subjects')) {
    if (has('.graph-legend')) return 'map';
    if (has('.materials-drop, .upload')) return 'materials';
    return 'subjects';
  }
  if (path.endsWith('/study')) {
    if (has('.quiz-result-metrics, .quiz-feedback')) return 'feedback';
    if (!preferences.tours.study || preferences.tours.study.status === 'active') return 'study';
    if (has('.flashcard')) return 'flashcards';
    if (has('.answers, .quiz-number, .activity-content textarea')) return 'quiz';
    if (has('.notes-body, .notes-content, .compiled-notes')) return 'notes';
    return 'study';
  }
  if (path.endsWith('/calendar')) return has('.task[open]') ? 'session' : 'calendar';
  if (path.endsWith('/profile')) return 'profile';
  if (path === '/demo' || path === '/account') return 'home';
  return '';
}

export function ProductTour({ scope, personal, path }: { scope: string; personal: boolean; path: string }) {
  const router = useRouter();
  const key = tourKey(scope);
  const memory = useRef<string | null>(null);
  const raw = useSyncExternalStore(subscribe, () => {
    try { return localStorage.getItem(key) ?? memory.current ?? '{}'; } catch { return memory.current ?? 'unavailable'; }
  }, () => 'loading');
  const preferences = readTourPreferences(raw);
  const [context, setContext] = useState<Context>();
  const [helpOpen, setHelpOpen] = useState(false);
  const [manual, setManual] = useState<string>();
  const [walkManual, setWalkManual] = useState(false);
  const [walkTarget, setWalkTarget] = useState<HTMLElement>();
  const help = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const focusNext = useRef(false);
  const requested = useRef<string | undefined>(undefined);
  const contextTour = featureTours.find(tour => tour.id === context?.id);
  const saved = context && preferences.tours[context.id];
  const inSetup = personal && path.endsWith('/onboarding');
  const walk = preferences.walkthrough;
  const walkIndex = Math.min(walk?.index ?? 0, walkthrough.length - 1);
  const walkStep = walkthrough[walkIndex];
  const walkActive = !inSetup && !helpOpen && (walkManual || (raw !== 'loading' && raw !== 'unavailable' && !walk && !preferences.all) || walk?.status === 'active');
  const enabled = !walkActive && !helpOpen && (manual === context?.id || (manual && context?.host.matches('dialog')) || (inSetup && !preferences.all && raw !== 'loading' && raw !== 'unavailable' && (!saved || saved.status === 'active')));
  const index = Math.max(0, context?.found.findIndex(item => item.step.id === saved?.step) ?? 0);
  const current = enabled ? context?.found[index] : undefined;

  const walkRoute = useCallback((route: string) => personal ? (route === '/demo' ? '/account' : '/account' + route) : route, [personal]);

  const persist = useCallback((update: (value: TourPreferences) => TourPreferences) => {
    let source = memory.current;
    try { source = localStorage.getItem(key) ?? source; } catch { /* Memory-only preferences still support dismissal. */ }
    const value = JSON.stringify(update(readTourPreferences(source)));
    memory.current = value;
    try { localStorage.setItem(key, value); } catch { /* Never affect workspace persistence. */ }
    window.dispatchEvent(new Event(changed));
  }, [key]);
  const walkSet = useCallback((status: 'active' | 'complete' | 'skipped', next: number) => {
    persist(value => ({ ...value, walkthrough: { status, index: next }, all: status !== 'active' || value.all }));
  }, [persist]);

  useEffect(() => {
    if (!walkActive) return;
    let wait: ReturnType<typeof setTimeout>;
    const locate = () => {
      const modal = Array.from(document.querySelectorAll<HTMLDialogElement>('dialog[open]')).at(-1);
      const root = modal ?? document.body;
      const target = targetFor(walkStep, root);
      setWalkTarget(previous => previous === target ? previous : target);
    };
    const observer = new MutationObserver(() => { clearTimeout(wait); wait = setTimeout(locate, 80); });
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['open', 'aria-pressed', 'aria-current', 'data-ready'] });
    locate();
    return () => { observer.disconnect(); clearTimeout(wait); };
  }, [walkActive, walkIndex, walkStep, path]);


  const walkMove = useCallback((next: number) => {
    if (next >= walkthrough.length) { walkSet('complete', walkthrough.length - 1); setWalkManual(false); router.push(walkRoute('/demo')); return; }
    const bounded = Math.max(0, next);
    if (walkStep.id === 'date' && bounded > walkIndex) document.querySelector<HTMLButtonElement>('dialog[open] [aria-label="Close dialog"]')?.click();
    walkSet('active', bounded);
    const destination = walkRoute(walkthrough[bounded].route);
    if (path !== destination) router.push(destination);
  }, [path, router, walkRoute, walkSet, walkStep.id, walkIndex]);
  useEffect(() => {
    if (!walkActive || walkTarget || !walkStep.optional) return;
    const timeout = window.setTimeout(() => walkMove(walkIndex + 1), 1200);
    return () => window.clearTimeout(timeout);
  }, [walkActive, walkTarget, walkStep, walkIndex, walkMove]);

  useEffect(() => {
    if (!walkActive || !walkTarget || !walkStep.advance) return;
    const clicked = () => {
      window.setTimeout(() => {
        if (walkStep.id === 'reveal' && walkTarget.getAttribute('aria-pressed') !== 'true') return;
        if (walkStep.id === 'session' && !walkTarget.parentElement?.hasAttribute('open')) return;
        if (walkStep.id === 'move' && !document.querySelector('dialog[open] input[name="date"]')) return;
        if (walkStep.id === 'materials' && !document.querySelector('.files, .materials-drop')) return;
        if (walkStep.id === 'map-tab' && !document.querySelector('.graph-legend')) return;
        walkMove(walkIndex + 1);
      }, 180);
    };
    walkTarget.addEventListener('click', clicked);
    return () => walkTarget.removeEventListener('click', clicked);
  }, [walkActive, walkTarget, walkStep, walkIndex, walkMove]);

  // Observe hydrated controls and client-side tabs as well as URL changes. Never click or submit targets.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const refresh = () => {
      const main = document.getElementById('main');
      if (!main || document.querySelector('.workspace[data-ready="false"]')) return;
      const modal = Array.from(document.querySelectorAll<HTMLDialogElement>('dialog[open]')).at(-1);
      const root = modal ?? main;
      const detected = contextId(path, root, readTourPreferences(raw));
      let id = detected === 'subjects' && (manual === 'map-entry' || manual === 'materials-entry') ? manual : detected;
      if (manual === 'map-entry' && detected === 'map') setManual('map');
      if (manual === 'materials-entry' && detected === 'materials') setManual('materials');
      if (requested.current) {
        const wanted = featureTours.find(tour => tour.id === requested.current);
        const local = path.replace(/^\/account/, '') || '/demo';
        if (wanted?.route === local) {
          // Help opens a relevant page. For demo tabs, guide the real tab instead of synthesising a click.
          if (wanted.id === 'map' && detected === 'subjects') id = 'map-entry';
          else if (wanted.id === 'materials' && detected === 'subjects') id = 'materials-entry';
          else id = detected;
          requested.current = undefined;
          setManual(id);
        }
      }
      const tour = featureTours.find(item => item.id === id);
      const available = tour?.steps.flatMap(step => { const target = targetFor(step, root); return target ? [{ step, target }] : []; }) ?? [];
      const found = id.endsWith('-entry') ? available.slice(0, 1) : available;
      const host = modal ?? document.querySelector<HTMLElement>('.workspace');
      if (!host) return;
      setContext(previous => previous?.id === id && previous.host === host && previous.route === path && previous.found.length === found.length && previous.found.every((item, i) => item.target === found[i].target && item.step === found[i].step)
        ? previous : { id, found, host, route: path });
    };
    const schedule = () => { clearTimeout(timer); timer = setTimeout(refresh, 80); };
    const observer = new MutationObserver(records => {
      if (records.some(record => !(record.target instanceof Element ? record.target : record.target.parentElement)?.closest('[data-tour-ui]'))) schedule();
    });
    observer.observe(document.body, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['open', 'aria-pressed', 'aria-current', 'disabled', 'data-ready', 'data-setup-stage'] });
    schedule();
    return () => { clearTimeout(timer); observer.disconnect(); };
  }, [path, raw, manual]);

  const finish = useCallback((all = false) => {
    persist(value => ({ ...value, all: all || value.all, tours: { ...value.tours, ...(context && { [context.id]: { status: 'skipped', step: current?.step.id ?? '' } }) } }));
    setManual(undefined);
    if (document.activeElement?.closest('[data-tour-ui]')) help.current?.focus();
  }, [context, current, persist]);

  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (helpOpen || current || walkActive) {
        // Dismiss guidance first; a second Escape can close the application dialog.
        event.preventDefault(); event.stopPropagation();
        if (helpOpen) { setHelpOpen(false); help.current?.focus(); } else if (walkActive) { walkSet('skipped', walkIndex); setWalkManual(false); } else finish();
      }
    };
    window.addEventListener('keydown', escape, true);
    return () => window.removeEventListener('keydown', escape, true);
  }, [current, finish, helpOpen, walkActive, walkIndex, walkSet]);

  function go(direction: number) {
    if (!context) return;
    const next = context.found[index + direction];
    persist(value => ({ ...value, tours: { ...value.tours, [context.id]: { status: next ? 'active' : 'complete', step: next?.step.id ?? current?.step.id ?? '' } } }));
    if (!next) { setManual(undefined); help.current?.focus(); }
    else focusNext.current = true;
  }

  useEffect(() => {
    if (!current) return;
    if (focusNext.current) { heading.current?.focus({ preventScroll: true }); focusNext.current = false; }
    const target = current.target;
    const onClick = () => {
      // Only navigation/disclosure steps opt in. Re-evaluate after the real UI action finishes.
      if (current.step.advance) persist(value => {
        const available = contextTour?.steps.filter(step => targetFor(step, context!.host.querySelector('#main') ?? context!.host)) ?? [];
        const position = available.findIndex(step => step.id === current.step.id);
        const next = available[position + 1];
        return { ...value, tours: { ...value.tours, [context!.id]: { status: next ? 'active' : 'complete', step: next?.id ?? current.step.id } } };
      });
    };
    const clicked = () => { if (current.step.advance) window.setTimeout(onClick, 160); };
    target.addEventListener('click', clicked);
    return () => target.removeEventListener('click', clicked);
  }, [current, context, contextTour, persist]);

  function start(id: string, resume = false) {
    const tour = featureTours.find(item => item.id === id);
    if (!tour) return;
    persist(value => ({ ...value, tours: { ...value.tours, [id]: { status: 'active', step: resume ? value.tours[id]?.step ?? '' : '' } } }));
    setHelpOpen(false); setManual(id); focusNext.current = true;
    if (context?.id !== id) {
      requested.current = id;
      router.push(personal ? (tour.route === '/demo' ? '/account' : '/account' + tour.route) : tour.route);
    }
  }

  function startWalk(resume = false) {
    const next = resume && walk?.status === 'active' ? walkIndex : 0;
    setWalkManual(true); setHelpOpen(false); walkMove(next);
  }
  function currentContext() {
    const root = document.querySelector('dialog[open]') ?? document.getElementById('main');
    return root ? contextId(path, root, readTourPreferences(raw)) : context?.id ?? '';
  }

  return <>
    <button ref={help} type="button" className="icon-button tour-help" aria-label="Tutorial help" title="Tutorial help" aria-expanded={helpOpen} onClick={() => setHelpOpen(value => !value)}><CircleHelp size={18} aria-hidden="true" /></button>
    {context && helpOpen && createPortal(<section data-tour-ui className="card tour-menu" role="region" aria-label="Tutorial help">
      <div className="row spread"><h2>Learn at your pace</h2><button className="icon-button" aria-label="Close tutorial help" onClick={() => { setHelpOpen(false); help.current?.focus(); }}><X size={18} /></button></div>
      <div className="row wrap"><button className="button primary" onClick={() => startWalk()}>Start complete walkthrough</button>
        {walk?.status === 'active' && <button className="button" onClick={() => startWalk(true)}>Resume walkthrough</button>}</div>
      {contextTour && <div className="row wrap"><button className="button" onClick={() => start(currentContext())}>Restart current tour</button>
        {saved?.status === 'active' && <button className="button" onClick={() => start(currentContext(), true)}>Resume tour</button>}</div>}
      <p>Short tours appear as you open features. Choose a page, then open its controls for more guidance.</p>
      <div className="tour-menu-list">{featureTours.filter(tour => ['setup-1', 'home', 'subjects', 'materials', 'study', 'map', 'calendar', 'profile'].includes(tour.id) && (personal || tour.family !== 'Setup')).map(tour =>
        <button type="button" className="button" key={tour.id} onClick={() => start(tour.id)}>{tour.name}</button>)}</div>
      <button className="text-link" onClick={() => { finish(true); setHelpOpen(false); }}>Skip all remaining tours</button>
      <details><summary>Reset tutorial preferences</summary><p>This resets guidance for this workspace only. Your study data stays saved.</p>
        <button className="button" onClick={() => { persist(() => ({ tours: {} })); setHelpOpen(false); setManual(context.id); }}>Reset tutorials only</button></details>
    </section>, context.host)}
    {walkActive && walkStep.id === 'welcome' && createPortal(<section data-tour-ui className="card tour-welcome" role="region" aria-label="Studyspace walkthrough">
      <small>Walkthrough · 1 of {walkthrough.length}</small><h2>Welcome to Studyspace</h2><p>Explore materials, practise, understand progress and shape a plan that fits you.</p>
      <div className="row spread"><button className="button" onClick={() => { walkSet('skipped', 0); setWalkManual(false); }}>Skip walkthrough</button><button className="button primary" onClick={() => walkMove(1)}>Start</button></div>
    </section>, document.querySelector('.workspace') ?? document.body)}
    {walkActive && walkStep.id !== 'welcome' && walkTarget && <AnchoredTip key={`walk:${walkIndex}`} target={walkTarget} host={walkTarget.closest('dialog') ?? document.querySelector('.workspace') ?? document.body}>
      <section data-tour-ui className="card product-tour" role="region" aria-label="Studyspace walkthrough step">
        <div className="row spread"><small>{walkStep.section} · {walkIndex + 1} of {walkthrough.length}</small><button className="text-link" onClick={() => { walkSet('skipped', walkIndex); setWalkManual(false); }}>Exit</button></div>
        <h2>{walkStep.title}</h2><p>{walkStep.text}</p>
        <div className="row spread"><button className="button" onClick={() => walkMove(walkIndex - 1)}>Back</button><button className="button primary" onClick={() => walkMove(walkIndex + 1)}>{walkIndex === walkthrough.length - 1 ? 'Finish' : 'Next'}</button></div>
        <button className="text-link tour-skip-all" onClick={() => walkMove(walkthrough.findIndex((item, i) => i > walkIndex && item.section !== walkStep.section) < 0 ? walkthrough.length : walkthrough.findIndex((item, i) => i > walkIndex && item.section !== walkStep.section))}>Skip section</button>
      </section>
    </AnchoredTip>}
    {walkActive && walkStep.id !== 'welcome' && !walkTarget && createPortal(<section data-tour-ui className="card tour-welcome" role="region" aria-label="Studyspace walkthrough step">
      <small>{walkStep.section} · {walkIndex + 1} of {walkthrough.length}</small><h2>{walkStep.title}</h2><p>This control is unavailable here. Continue to the next part of the workspace.</p>
      <div className="row spread"><button className="button" onClick={() => walkMove(walkIndex - 1)}>Back</button><button className="button primary" onClick={() => walkMove(walkIndex + 1)}>Next</button></div>
      <button className="text-link" onClick={() => { walkSet('skipped', walkIndex); setWalkManual(false); }}>Exit walkthrough</button>
    </section>, document.querySelector('.workspace') ?? document.body)}
    {current && context && contextTour && context.route === path && <AnchoredTip key={`${context.id}:${current.step.id}`} target={current.target} host={context.host}>
      <section data-tour-ui className="card product-tour" role="region" aria-labelledby="tour-title">
        <div className="row spread"><small>{contextTour.name} · {index + 1} of {context.found.length}</small><button type="button" className="text-link" onClick={() => finish()}>Skip</button></div>
        <h2 id="tour-title" ref={heading} tabIndex={-1}>{current.step.title}</h2>
        <p>{!personal && current.step.demo ? current.step.demo : current.step.text}</p>
        <div className="row spread"><button type="button" className="button" disabled={index === 0} onClick={() => go(-1)}>Back</button><button type="button" className="button primary" onClick={() => go(1)}>{index === context.found.length - 1 ? 'Finish' : 'Next'}</button></div>
        <button type="button" className="text-link tour-skip-all" onClick={() => finish(true)}>Skip all tours</button>
      </section>
    </AnchoredTip>}
  </>;
}

function AnchoredTip({ target, host, children }: { target: HTMLElement; host: HTMLElement; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<{ x: number; y: number; top: number; left: number; width: number; height: number; arrow: number; side: string; compact: boolean }>();
  useEffect(() => {
    let frame = 0;
    const scroll = target.closest('.scroll-area') ?? target.closest('dialog');
    target.setAttribute('data-tour-highlight', '');
    const position = () => {
      const card = box.current;
      if (!card || !target.isConnected || !visible(target)) { setLayout(undefined); return; }
      const viewport = window.visualViewport;
      const width = viewport?.width ?? window.innerWidth, height = viewport?.height ?? window.innerHeight;
      const ox = viewport?.offsetLeft ?? 0, oy = viewport?.offsetTop ?? 0;
      const r = target.getBoundingClientRect(), w = card.offsetWidth, h = card.offsetHeight, gap = 12, edge = 10;
      const origin = host.matches('dialog') ? host.getBoundingClientRect() : null;
      const shiftX = origin?.left ?? 0, shiftY = origin?.top ?? 0;
      const clip = scroll?.getBoundingClientRect();
      const top = Math.max(r.top, clip?.top ?? oy, oy), bottom = Math.min(r.bottom, clip?.bottom ?? height + oy, height + oy);
      const left = Math.max(r.left, ox), right = Math.min(r.right, ox + width);
      if (bottom <= top || right <= left) { setLayout(undefined); return; }
      const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(n, high));
      let side = 'bottom', x = clamp((left + right - w) / 2, ox + edge, ox + width - w - edge), y = bottom + gap;
      if (bottom + gap + h <= oy + height - edge) { /* Prefer below. */ }
      else if (top - gap - h >= oy + edge) { side = 'top'; y = top - gap - h; }
      else if (right + gap + w <= ox + width - edge) { side = 'right'; x = right + gap; y = clamp((top + bottom - h) / 2, oy + edge, oy + height - h - edge); }
      else if (left - gap - w >= ox + edge) { side = 'left'; x = left - gap - w; y = clamp((top + bottom - h) / 2, oy + edge, oy + height - h - edge); }
      else {
        // Keep the whole card visible when no side has enough space.
        side = top - oy > oy + height - bottom ? 'top' : 'bottom';
        y = clamp(side === 'top' ? top - h - gap : bottom + gap, oy + edge, oy + height - h - edge);
      }
      x = clamp(x, ox + edge, ox + width - w - edge);
      y = clamp(y, oy + edge, oy + height - h - edge);
      const arrow = side === 'top' || side === 'bottom' ? clamp((left + right) / 2 - x, 16, w - 16) : clamp((top + bottom) / 2 - y, 16, h - 16);
      setLayout({ x: x - shiftX, y: y - shiftY, top: top - shiftY, left: left - shiftX, width: right - left, height: bottom - top, arrow, side, compact: h > height - edge * 2 });
    };
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(position); };
    target.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    const resize = new ResizeObserver(schedule);
    resize.observe(target); if (box.current) resize.observe(box.current);
    if (scroll) resize.observe(scroll);
    const content = new MutationObserver(records => {
      if (records.some(record => !(record.target instanceof Element ? record.target : record.target.parentElement)?.closest('[data-tour-ui]'))) schedule();
    });
    content.observe(host.querySelector('#main') ?? host, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['open', 'class'] });
    window.addEventListener('resize', schedule); document.addEventListener('scroll', schedule, true);
    window.visualViewport?.addEventListener('resize', schedule); window.visualViewport?.addEventListener('scroll', schedule);
    schedule();
    return () => { cancelAnimationFrame(frame); resize.disconnect(); content.disconnect(); target.removeAttribute('data-tour-highlight'); window.removeEventListener('resize', schedule); document.removeEventListener('scroll', schedule, true); window.visualViewport?.removeEventListener('resize', schedule); window.visualViewport?.removeEventListener('scroll', schedule); };
  }, [target, host]);
  return createPortal(<div data-tour-ui className="tour-layer">
    {layout && <div className="tour-spotlight" style={{ left: layout.left - 3, top: layout.top - 3, width: layout.width + 6, height: layout.height + 6 }} />}
    <div ref={box} className="tour-anchor" data-side={layout?.side} data-compact={layout?.compact || undefined} style={{ left: layout?.x ?? 0, top: layout?.y ?? 0, visibility: layout ? 'visible' : 'hidden', '--tour-arrow': `${layout?.arrow ?? 20}px` } as React.CSSProperties}>{children}<i className="tour-arrow" aria-hidden="true" /></div>
  </div>, host.matches('dialog') ? host : document.body);
}
