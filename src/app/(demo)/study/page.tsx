import { Suspense } from 'react';
import { Study } from '@/components/study';
import { State } from '@/components/ui';
export default function Page() { return <Suspense fallback={<State kind="loading">Loading study workspace…</State>}><Study /></Suspense>; }
