'use client';

import { CircleHelp, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { featureTours, readTourPreferences, tourKey, type TourPreferences, type TourStep } from '@/lib/product-tours';
import { chapters, mapNodes, sampleButton, sessionButton, studyMode, subjectTab, walkthrough, type TourView } from '@/lib/product-walkthrough';

const changed = 'studyspace-tour-preference';
function subscribe(listener: () => void) {
  window.addEventListener('storage', listener);
  window.addEventListener(changed, listener);
  return () => { window.removeEventListener('storage', listener); window.removeEventListener(changed, listener); };
}
function visible(element: HTMLElement) {
  const visibility = element.checkVisibility?.({ checkVisibilityCSS: true }) ?? getComputedStyle(element).visibility === 'visible';
  return visibility && !!element.getClientRects().length && !element.matches(':disabled, [aria-disabled="true"]');
}
function targetFor(step: Pick<TourStep, 'selector' | 'match'>, root: Element) {
  if (!step.selector) return;
  return Array.from(root.querySelectorAll<HTMLElement>(step.selector)).find(element =>
    !element.closest('[data-tour-ui]') && visible(element) && (!step.match || new RegExp(step.match, 'i').test(element.textContent?.trim() ?? '')));
}
type Found = { step: TourStep; target: HTMLElement };
type Context = { id: string; found: Found[]; host: HTMLElement; route: string };

const preview = 'dialog[open]:has(.material-preview)';
function closeSourcePreview() {
  document.querySelector<HTMLButtonElement>(preview + ' [aria-label="Close dialog"]')?.click();
}

// Only navigation and local disclosure controls belong here. Opening demo flashcards through its route avoids
// the activity button's normal "started" write. No learning activity, upload, save or inference is submitted.
function prepareView(view: TourView, root: HTMLElement, personal: boolean, attempt: (id: string, action: () => void) => void, navigate: (href: string) => void): boolean {
  const find = (selector: string) => targetFor({ selector }, root);
  const select = (control: Pick<TourStep, 'selector' | 'match'>, scope: Element = root) => {
    const button = targetFor(control, scope);
    if (!button || button.matches('[aria-current]:not([aria-current="false"]), [aria-pressed="true"]')) return true;
    attempt(button.getAttribute('href') ?? (control.match || control.selector), () => button.click());
    return false;
  };
  const study = view === 'guided' || view === 'cards' || view === 'revealed' || view === 'free';
  if (view === 'source') {
    if (!select(subjectTab('Materials'))) return false;
    if (!personal && targetFor(sampleButton, root)) {
      if (document.querySelector(preview)) return true;
      return select(sampleButton);
    }
    const analysis = find('.analysis-toggle');
    if (analysis && analysis.getAttribute('aria-expanded') !== 'true') {
      attempt('analysis', () => analysis.click());
      return false;
    }
    return true;
  }
  if (view === 'materials' || view === 'topics' || view === 'map' || view === 'inspector') {
    if (document.querySelector(preview)) {
      attempt('close source', closeSourcePreview);
      return false;
    }
    const label = view === 'materials' ? 'Materials' : view === 'topics' ? 'Topics' : 'Knowledge Map';
    if (!select(subjectTab(label))) return false;
    if (view === 'inspector' && !find('.graph-inspector .topic-metrics, .graph-inspector .mastery-unassessed')) {
      const node = find(mapNodes);
      if (node) { attempt('node', () => node.click()); return false; }
    }
    return true;
  }
  if (study) {
    const free = view === 'free';
    if (!select(studyMode(free ? 'Free study' : 'Guided study'))) return false;
    if (free) {
      const topic = find('.topic-row');
      return !topic || !!find('.activity-button') || select({ selector: '.topic-row' });
    }
    if (view === 'guided') {
      const url = new URL(location.href);
      if (!personal && url.searchParams.has('activity')) {
        url.searchParams.delete('activity');
        attempt('guided overview', () => navigate(url.pathname + url.search));
        return false;
      }
      return true;
    }
    const card = find('.flashcard');
    if (!card) {
      const option = { selector: '.activity-button', match: '^Flashcards' };
      if (personal) {
        if (!select(option)) return false;
        return !targetFor(option, root) || !!find('.state-empty, .state-error');
      }
      if (!targetFor(option, root) || new URLSearchParams(location.search).get('activity') === 'flashcards') return true;
      attempt('guided flashcards', () => {
        const url = new URL(location.href);
        url.searchParams.set('activity', 'flashcards');
        navigate(url.pathname + url.search);
      });
      return false;
    }
    if ((view === 'revealed') !== (card.getAttribute('aria-pressed') === 'true')) {
      attempt('flip', () => card.click());
      return false;
    }
    return true;
  }
  if (view === 'session') {
    if (find('.task[open] > summary')) return true;
    return select(sessionButton);
  }
  return true;
}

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
  const [walkPosition, setWalkPosition] = useState<{ index: number; path: string; target?: HTMLElement }>();
  const help = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const focusNext = useRef(false);
  const requested = useRef<string | undefined>(undefined);
  const contextTour = featureTours.find(tour => tour.id === context?.id);
  const saved = context && preferences.tours[context.id];
  const inSetup = path.endsWith('/onboarding');
  const walk = preferences.walkthrough;
  const walkIndex = Math.min(walk?.index ?? 0, walkthrough.length - 1);
  const walkStep = walkthrough[walkIndex];
  const walkActive = !inSetup && !helpOpen && !manual && !preferences.all && ((raw !== 'loading' && raw !== 'unavailable' && !walk) || walk?.status === 'active');
  const enabled = !walkActive && !helpOpen && (manual === context?.id || (manual && context?.host.matches('dialog')) || (personal && inSetup && !preferences.all && raw !== 'loading' && raw !== 'unavailable' && (!saved || saved.status === 'active')));
  const readyStep = walkPosition?.index === walkIndex && walkPosition.path === path ? walkPosition : undefined;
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
    persist(value => ({ ...value, walkthrough: { status, index: next, version: 2 } }));
  }, [persist]);

  const dismissWalk = useCallback(() => {
    if (walkStep.view === 'source') closeSourcePreview();
    walkSet('skipped', walkIndex);
    help.current?.focus({ preventScroll: true });
  }, [walkIndex, walkSet, walkStep.view]);

  const walkMove = useCallback((next: number, followedLink = false) => {
    if (next >= walkthrough.length) { walkSet('complete', walkIndex); router.push(walkRoute('/demo')); return; }
    const bounded = Math.max(0, next);
    const destination = walkRoute(walkthrough[bounded].route);
    if (walkStep.view === 'source' && (path !== destination || bounded === 0)) closeSourcePreview();
    walkSet('active', bounded);
    if (!followedLink && path !== destination) router.push(destination);
  }, [path, router, walkRoute, walkSet, walkStep.view, walkIndex]);

  useEffect(() => {
    if (!walkActive || walkStep.id === 'welcome') return;
    let frame = 0;
    const attempts = new Set<string>();
    const attempt = (id: string, action: () => void) => {
      if (attempts.has(id)) return;
      attempts.add(id);
      action();
    };
    const destination = walkRoute(walkStep.route);
    let expired = false;
    function refresh() {
      const main = document.getElementById('main');
      if (path !== destination || !main || document.querySelector('.workspace[data-ready="false"]')) {
        if (expired) setWalkPosition({ index: walkIndex, path });
        return;
      }
      const open = document.querySelector<HTMLDialogElement>('dialog[open]');
      if (open && !open.matches(preview)) return;
      const prepared = !walkStep.view || prepareView(walkStep.view, main, personal, attempt, href => router.push(href, { scroll: false }));
      const root = document.querySelector(preview) ?? main;
      const target = prepared ? targetFor(walkStep, root) : undefined;
      if (target || expired) setWalkPosition(old => old?.index === walkIndex && old.path === path && old.target === target ? old : { index: walkIndex, path, target });
    }
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(refresh); };
    const observer = new MutationObserver(records => {
      if (records.some(record => !(record.target instanceof Element ? record.target : record.target.parentElement)?.closest('[data-tour-ui]'))) schedule();
    });
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['open', 'aria-pressed', 'aria-current', 'aria-expanded', 'disabled', 'data-ready'] });
    const deadline = window.setTimeout(() => { expired = true; schedule(); }, 2500);
    schedule();
    return () => { observer.disconnect(); cancelAnimationFrame(frame); clearTimeout(deadline); };
  }, [walkActive, walkIndex, walkStep, path, personal, router, walkRoute]);

  useEffect(() => {
    if (!walkActive || !readyStep || !walkStep.direct) return;
    const trigger = walkStep.direct;
    const clicked = (event: MouseEvent) => {
      if (!(event.target instanceof Element) || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const chosen = event.target.closest(trigger.selector);
      if (!(chosen instanceof HTMLElement) || (trigger.match && !new RegExp(trigger.match, 'i').test(chosen.textContent?.trim() ?? ''))) return;
      if (chosen.closest('.task[open]') && walkStep.id === 'calendar') return;
      walkMove(walkIndex + 1, chosen.matches('[data-tour-nav]'));
    };
    // The real control's handler runs first. The next step still waits for its actual view.
    document.addEventListener('click', clicked);
    return () => document.removeEventListener('click', clicked);
  }, [walkActive, readyStep, walkStep, walkIndex, walkMove]);

  // Observe hydrated controls and client-side tabs as well as URL changes. Never click or submit targets.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const refresh = () => {
      const main = document.getElementById('main');
      if (!main || document.querySelector('.workspace[data-ready="false"]')) return;
      const modal = Array.from(document.querySelectorAll<HTMLDialogElement>('dialog[open]')).at(-1);
      const root = modal ?? main;
      const detected = contextId(path, root, readTourPreferences(raw));
      let id = detected;
      if (!modal && path.endsWith('/subjects')) {
        if (manual === 'map-entry' && detected !== 'map') id = manual;
        if (manual === 'materials-entry' && detected !== 'materials') id = manual;
      }
      if (manual === 'map-entry' && detected === 'map') setManual('map');
      if (manual === 'materials-entry' && detected === 'materials') setManual('materials');
      if (requested.current) {
        const wanted = featureTours.find(tour => tour.id === requested.current);
        const local = path.replace(/^\/account/, '') || '/demo';
        if (wanted?.route === local && !modal) {
          // Help opens a relevant page. For demo tabs, guide the real tab instead of synthesising a click.
          if (wanted.id === 'map' && detected !== 'map') id = 'map-entry';
          else if (wanted.id === 'materials' && detected !== 'materials') id = 'materials-entry';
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
        if (helpOpen) { setHelpOpen(false); help.current?.focus(); } else if (walkActive) dismissWalk(); else finish();
      }
    };
    window.addEventListener('keydown', escape, true);
    return () => window.removeEventListener('keydown', escape, true);
  }, [current, dismissWalk, finish, helpOpen, walkActive]);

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
    let pending: number | undefined;
    const clicked = () => {
      if (!current.step.advance) return;
      window.clearTimeout(pending);
      pending = window.setTimeout(onClick, 160);
    };
    target.addEventListener('click', clicked);
    return () => { target.removeEventListener('click', clicked); window.clearTimeout(pending); };
  }, [current, context, contextTour, persist]);

  function start(id: string, resume = false) {
    const tour = featureTours.find(item => item.id === id);
    if (!tour) return;
    persist(value => ({ ...value, tours: { ...value.tours, [id]: { status: 'active', step: resume ? value.tours[id]?.step ?? '' : '' } } }));
    setHelpOpen(false); setManual(id); focusNext.current = true;
    const destination = walkRoute(tour.route);
    requested.current = currentContext() === id ? undefined : id;
    if (path !== destination) router.push(destination);
  }

  function startWalk(resume = false) {
    const next = resume && walk?.status === 'active' ? walkIndex : 0;
    if (preferences.all) persist(value => ({ ...value, all: false }));
    setManual(undefined); setHelpOpen(false); walkMove(next);
  }
  function currentContext() {
    const root = document.querySelector('dialog[open]') ?? document.getElementById('main');
    return root ? contextId(path, root, readTourPreferences(raw)) : context?.id ?? '';
  }

  const workspace = context?.host.closest<HTMLElement>('.workspace');
  const walkTarget = readyStep?.target?.isConnected ? readyStep.target : undefined;
  const essential = workspace && walkActive && (walkStep.id === 'welcome' || readyStep);
  const welcome = walkStep.id === 'welcome';
  const offRoute = !welcome && path !== walkRoute(walkStep.route);
  const essentialCard = essential && <section data-tour-ui className={`card product-tour${walkTarget ? '' : ' tour-welcome'}`} role="region" aria-label={welcome ? 'Essential Tour' : 'Essential Tour step'}>
    {!welcome && <small className="tour-progress">Chapter {walkStep.chapter} of {chapters.length} · {chapters[walkStep.chapter - 1]}</small>}
    <h2>{walkStep.title}</h2>
    <p>{offRoute ? 'Return to the tour when you’re ready.' : !walkTarget && walkStep.fallback ? walkStep.fallback : !personal && walkStep.demo ? walkStep.demo : walkStep.text}</p>
    <TourControls back={welcome ? undefined : () => walkMove(walkIndex - 1)} skip={dismissWalk}
      primary={welcome ? 'Start tour' : offRoute ? 'Return to tour' : walkIndex === walkthrough.length - 1 ? 'Finish' : walkTarget ? walkStep.primary ?? (walkStep.id === 'materials' && !personal && targetFor(sampleButton, document.body) ? 'View sample' : 'Next') : 'Next'}
      next={() => offRoute ? router.push(walkRoute(walkStep.route)) : walkMove(walkIndex + 1)} />
  </section>;

  return <>
    <button ref={help} type="button" className="icon-button tour-help" aria-label="Tutorial help" title="Tutorial help" aria-expanded={helpOpen} onClick={() => setHelpOpen(value => !value)}><CircleHelp size={18} aria-hidden="true" /></button>
    {context && helpOpen && createPortal(<section data-tour-ui className="card tour-menu" role="region" aria-label="Tutorial help">
      <div className="row spread"><h2>Learn at your pace</h2><button className="icon-button" aria-label="Close tutorial help" onClick={() => { setHelpOpen(false); help.current?.focus(); }}><X size={18} /></button></div>
      {!inSetup && <div className="row wrap"><button className="button primary" onClick={() => startWalk()}>{walk ? 'Restart Essential Tour' : 'Start Essential Tour'}</button>
        {walk?.status === 'active' && <button className="button" onClick={() => startWalk(true)}>Resume Essential Tour</button>}</div>}
      {contextTour && <div className="row wrap"><button className="button" onClick={() => start(currentContext())}>Restart current tour</button>
        {saved?.status === 'active' && <button className="button" onClick={() => start(currentContext(), true)}>Resume tour</button>}</div>}
      <p>Explore a feature guide whenever you need it.</p>
      <div className="tour-menu-list">{featureTours.filter(tour => ['setup-1', 'home', 'subjects', 'materials', 'study', 'map', 'calendar', 'profile'].includes(tour.id) && (personal || tour.family !== 'Setup')).map(tour =>
        <button type="button" className="button" key={tour.id} onClick={() => start(tour.id)}>{tour.name}</button>)}</div>
      <button className="text-link" onClick={() => { finish(true); setHelpOpen(false); }}>Skip all remaining tours</button>
      <details><summary>Reset tutorial preferences</summary><p>This resets guidance for this workspace only. Your study data stays saved.</p>
        <button className="button" onClick={() => { persist(() => ({ tours: {} })); setHelpOpen(false); setManual(context.id); }}>Reset tutorials only</button></details>
    </section>, context.host)}
    {essentialCard && workspace && (walkTarget
      ? <AnchoredTip key={`walk:${walkIndex}`} target={walkTarget} host={walkTarget.closest<HTMLDialogElement>('dialog') ?? workspace}>{essentialCard}</AnchoredTip>
      : createPortal(essentialCard, workspace))}
    {current && context && contextTour && context.route === path && <AnchoredTip key={`${context.id}:${current.step.id}`} target={current.target} host={context.host}>
      <section data-tour-ui className="card product-tour" role="region" aria-labelledby="tour-title">
        <small className="tour-progress">{contextTour.name} · {index + 1} of {context.found.length}</small>
        <h2 id="tour-title" ref={heading} tabIndex={-1}>{current.step.title}</h2>
        <p>{!personal && current.step.demo ? current.step.demo : current.step.text}</p>
        <TourControls back={() => go(-1)} backDisabled={index === 0} skip={() => finish()}
          primary={index === context.found.length - 1 ? 'Finish' : 'Next'} next={() => go(1)} />
      </section>
    </AnchoredTip>}
  </>;
}

function TourControls({ back, backDisabled, skip, primary, next }: {
  back?: () => void; backDisabled?: boolean; skip: () => void; primary: string; next: () => void;
}) {
  return <div className="tour-controls">
    <button type="button" className="tour-skip" onClick={skip}>Skip tour</button>
    {back && <button type="button" className="button" disabled={backDisabled} onClick={back}>Back</button>}
    <button type="button" className="button primary tour-next" onClick={next}>{primary}</button>
  </div>;
}

function AnchoredTip({ target, host, children }: { target: HTMLElement; host: HTMLElement; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<{ x: number; y: number; top: number; left: number; width: number; height: number; arrow: number; side: string; compact: boolean }>();
  useEffect(() => {
    let frame = 0;
    const scroll = target.closest<HTMLElement>('dialog, .scroll-area');
    target.setAttribute('data-tour-highlight', '');
    const position = () => {
      const card = box.current;
      if (!card || !target.isConnected || !visible(target)) { setLayout(undefined); return; }
      const viewport = window.visualViewport;
      const width = viewport?.width ?? window.innerWidth, height = viewport?.height ?? window.innerHeight;
      const ox = viewport?.offsetLeft ?? 0, oy = viewport?.offsetTop ?? 0;
      const r = target.getBoundingClientRect(), w = card.offsetWidth, h = card.offsetHeight, gap = 12, edge = 10;
      // A transformed dialog temporarily becomes the containing block during its entrance animation.
      const origin = host.matches('dialog') && getComputedStyle(host).transform !== 'none' ? host.getBoundingClientRect() : null;
      const shiftX = origin?.left ?? 0, shiftY = origin?.top ?? 0;
      const clip = scroll?.getBoundingClientRect();
      const top = Math.max(r.top, clip?.top ?? oy, oy), bottom = Math.min(r.bottom, clip?.bottom ?? height + oy, height + oy);
      const left = Math.max(r.left, ox), right = Math.min(r.right, ox + width);
      const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(n, high));
      const column = clamp((left + right - w) / 2, ox + edge, ox + width - w - edge);
      const row = clamp((top + bottom - h) / 2, oy + edge, oy + height - h - edge);
      const placements = [
        { side: 'right', x: right + gap, y: row },
        { side: 'left', x: left - gap - w, y: row },
        { side: 'bottom', x: column, y: bottom + gap },
        { side: 'top', x: column, y: top - gap - h },
      ];
      const inView = bottom > top && right > left;
      const match = inView && placements.find(({ x, y }) => x >= ox + edge && x + w <= ox + width - edge && y >= oy + edge && y + h <= oy + height - edge);
      let compactY = oy + height - h - edge;
      if (!match && scroll && inView && bottom + gap > compactY && top < compactY + h) {
        const before = scroll.scrollTop;
        scroll.scrollTop += bottom + gap - compactY;
        if (scroll.scrollTop !== before) { schedule(); return; }
        if ((top + bottom) / 2 > oy + height / 2) compactY = oy + edge;
      }
      // When the user scrolls the target off screen, keep guidance reachable without a misleading arrow.
      const { x, y, side } = match || { x: ox + Math.max(edge, (width - w) / 2), y: Math.max(oy + edge, compactY), side: 'compact' };
      const arrow = side === 'top' || side === 'bottom' ? clamp((left + right) / 2 - x, 16, w - 16) : clamp((top + bottom) / 2 - y, 16, h - 16);
      setLayout({ x: x - shiftX, y: y - shiftY, top: top - shiftY, left: left - shiftX, width: Math.max(0, right - left), height: Math.max(0, bottom - top), arrow, side, compact: side === 'compact' });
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
    host.addEventListener('animationend', schedule);
    window.visualViewport?.addEventListener('resize', schedule); window.visualViewport?.addEventListener('scroll', schedule);
    schedule();
    return () => { cancelAnimationFrame(frame); resize.disconnect(); content.disconnect(); target.removeAttribute('data-tour-highlight'); window.removeEventListener('resize', schedule); document.removeEventListener('scroll', schedule, true); host.removeEventListener('animationend', schedule); window.visualViewport?.removeEventListener('resize', schedule); window.visualViewport?.removeEventListener('scroll', schedule); };
  }, [target, host]);
  return createPortal(<div data-tour-ui className="tour-layer">
    {layout && layout.width > 0 && layout.height > 0 && <div className="tour-spotlight" style={{ left: layout.left - 3, top: layout.top - 3, width: layout.width + 6, height: layout.height + 6 }} />}
    <div ref={box} className="tour-anchor" data-side={layout?.side} data-compact={layout?.compact || undefined} style={{ left: layout?.x ?? 0, top: layout?.y ?? 0, visibility: layout ? 'visible' : 'hidden', '--tour-arrow': `${layout?.arrow ?? 20}px` } as React.CSSProperties}>{children}<i className="tour-arrow" aria-hidden="true" /></div>
  </div>, host);
}
