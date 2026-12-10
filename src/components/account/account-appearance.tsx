'use client';

import { useSyncExternalStore, type ReactNode } from 'react';

const preference = '(prefers-color-scheme: dark)';

function subscribe(onChange: () => void) {
  const media = window.matchMedia(preference);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

export function AccountAppearance({ children, appearance = 'system', personal = false }: { children: ReactNode; appearance?: 'system' | 'light' | 'dark'; personal?: boolean }) {
  const dark = useSyncExternalStore(subscribe, () => window.matchMedia(preference).matches, () => false);
  const theme = appearance === 'system' ? (dark ? 'dark' : 'light') : appearance;
  return <div className={personal ? 'workspace personal-workspace' : 'workspace account-workspace'} data-theme={theme}>{children}</div>;
}
