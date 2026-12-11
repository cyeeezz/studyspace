'use client';

import { useRouter } from 'next/navigation';
import { useCallback, type ComponentProps } from 'react';
import { ResourceStudy } from './resource-study';

// A scheduled session in Guided Study. After an activity is completed, the page refreshes so the server can record
// which planned activities the new evidence satisfies; opening the session records nothing.
export function PlannedResourceStudy(props: Omit<ComponentProps<typeof ResourceStudy>, 'onProgress'>) {
  const router = useRouter();
  const refresh = useCallback(() => router.refresh(), [router]);
  return <ResourceStudy {...props} onProgress={refresh} />;
}
