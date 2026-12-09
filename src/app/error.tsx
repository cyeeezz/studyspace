'use client';
import { State } from '@/components/ui';
export default function ErrorPage({ reset }: { reset: () => void }) { return <div className="stack"><State kind="error">This view could not load.</State><button className="button primary" onClick={reset}>Try again</button></div>; }
