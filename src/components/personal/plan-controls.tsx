'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { RefreshCw } from 'lucide-react';
import { refreshStudyPlan, skipPlannedSession } from '@/app/personal/actions';
import { State } from '@/components/ui';

// Small client controls for the saved plan. Each calls a validated server action; nothing changes on display alone.
export function SkipSession({ id }: { id: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState(false);
  if (confirming) return <div className="row wrap"><span className="quiet">Skip this session? The plan will make room for the topic later if it still needs it.</span>
    <button className="button small" disabled={pending} onClick={() => start(async () => { const result = await skipPlannedSession(id); if (result.error) setError(result.error); setConfirming(false); })}>Skip session</button>
    <button className="button small" onClick={() => setConfirming(false)}>Keep</button>{error && <State kind="error">{error}</State>}</div>;
  return <><button className="text-link" onClick={() => setConfirming(true)}>Skip</button>{error && <State kind="error">{error}</State>}</>;
}

export function RefreshPlan() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [message, setMessage] = useState('');
  return <span className="row wrap"><button className="text-link" disabled={pending} onClick={() => start(async () => {
    const result = await refreshStudyPlan();
    setMessage(result.error ?? 'Plan refreshed.');
    router.refresh();
  })}><RefreshCw size={14} /> {pending ? 'Refreshing…' : 'Refresh plan'}</button>{message && <small className="quiet" role="status">{message}</small>}</span>;
}

export function PlanNotes({ change, warnings }: { change: string | null; warnings: string[] }) {
  if (!change && !warnings.length) return null;
  return <div className="stack plan-notes">
    {change && <p className="quiet">{change}</p>}
    {warnings.length > 0 && <State>{warnings[0]}</State>}
    {warnings.length > 1 && <details className="personal-edit"><summary>{warnings.length - 1} more plan {warnings.length === 2 ? 'note' : 'notes'}</summary><ul className="list-clean stack">{warnings.slice(1).map(text => <li key={text} className="quiet">{text}</li>)}</ul></details>}
  </div>;
}
