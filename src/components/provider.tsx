'use client';

import { createContext, useContext, useSyncExternalStore, type ReactNode } from 'react';
import { initial, restoreDemo, type Demo } from '@/lib/demo';

const key = 'study-workspace-demo-v1';
const hydrationSubscription = () => () => {};
const listeners = new Set<() => void>();
let cached = initial;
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
      cached = raw ? restoreDemo(JSON.parse(raw)) : initial;
      lastRaw = raw;
    }
  } catch { return cached; }
  return cached;
}
function update(change: (state: Demo) => Demo) {
  cached = change(snapshot());
  try {
    const raw = JSON.stringify(cached);
    localStorage.setItem(key, raw);
    lastRaw = raw;
  } catch { memoryOnly = true; }
  listeners.forEach(listener => listener());
}
const Context = createContext({ state: initial, update });
export function DemoProvider({ children }: { children: ReactNode }) {
  const state = useSyncExternalStore(subscribe, snapshot, () => initial);
  const ready = useSyncExternalStore(hydrationSubscription, () => true, () => false);
  return <Context.Provider value={{ state, update }}><div className="workspace" data-ready={ready} data-theme={state.dark ? 'dark' : 'light'}>{children}</div></Context.Provider>;
}
export function useDemo() { return useContext(Context); }
