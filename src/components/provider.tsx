'use client';

import { createContext, useContext, useSyncExternalStore, type ReactNode } from 'react';
import { initial, restoreDemo, type Demo } from '@/lib/demo';
import { syncDemo } from '@/lib/demo-engine';

// v2: the plan and mastery come from the real planner and mastery engines (Milestone 6B), so earlier saves restart.
const key = 'study-workspace-demo-v2';
// Every state passes through the engines, so mastery and the plan always reflect the demo's evidence.
const start = syncDemo(initial);
const hydrationSubscription = () => () => {};
const listeners = new Set<() => void>();
let cached = start;
let lastRaw: string | null | undefined;
let memoryOnly = false;

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => { listeners.delete(listener); window.removeEventListener('storage', listener); };
}
function snapshot() {
  if (memoryOnly) return cached;
  try {
    const raw = localStorage.getItem(key);
    if (raw !== lastRaw) {
      cached = raw ? syncDemo(restoreDemo(JSON.parse(raw))) : start;
      lastRaw = raw;
    }
  } catch { return cached; }
  return cached;
}
function update(change: (state: Demo) => Demo) {
  cached = syncDemo(change(snapshot()));
  try {
    const raw = JSON.stringify(cached);
    localStorage.setItem(key, raw);
    lastRaw = raw;
  } catch { memoryOnly = true; }
  listeners.forEach(listener => listener());
}
const Context = createContext({ state: start, update });
export function DemoProvider({ children }: { children: ReactNode }) {
  const state = useSyncExternalStore(subscribe, snapshot, () => start);
  const ready = useSyncExternalStore(hydrationSubscription, () => true, () => false);
  return <Context.Provider value={{ state, update }}><div className="workspace" data-ready={ready} data-theme={state.dark ? 'dark' : 'light'}>{children}</div></Context.Provider>;
}
export function useDemo() { return useContext(Context); }
