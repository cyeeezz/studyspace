'use client';

import { useSyncExternalStore, type ReactNode } from 'react';

const preference = '(prefers-color-scheme: dark)';

function subscribe(onChange: () => void) {
  const media = window.matchMedia(preference);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

export function AccountAppearance({ children }: { children: ReactNode }) {
  const dark = useSyncExternalStore(subscribe, () => window.matchMedia(preference).matches, () => false);
  return <div className="workspace account-workspace" data-theme={dark ? 'dark' : 'light'}>{children}</div>;
}
