'use client';

import { startTransition, useActionState, useEffect, useRef, type ReactNode } from 'react';
import type { savePersonal } from '@/app/personal/actions';
import Link from 'next/link';

type Action = (previous: Parameters<typeof savePersonal>[2], form: FormData) => ReturnType<typeof savePersonal>;

export function PersonalForm({ action, children, label, danger, backSubmit, backHref, resetOnSave, secondary }: {
  action: Action; children?: ReactNode; label: string; danger?: boolean; backSubmit?: boolean; backHref?: string; resetOnSave?: boolean; secondary?: boolean;
}) {
  const [state, submit, pending] = useActionState(action, {});
  const formRef = useRef<HTMLFormElement>(null);
  const busy = useRef(false);
  useEffect(() => {
    if (pending) return;
    busy.current = false;
    if (state.saved && resetOnSave) formRef.current?.reset();
    // Lets a surrounding dialog close after a successful save, as the demo's dialogs do.
    if (state.saved) formRef.current?.dispatchEvent(new CustomEvent('personal-saved', { bubbles: true }));
  }, [pending, state, resetOnSave]);

  return <form action={submit} ref={formRef} className="stack personal-form" aria-busy={pending} onSubmit={event => {
    event.preventDefault();
    if (busy.current) return;
    busy.current = true;
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const data = new FormData(event.currentTarget, submitter);
    startTransition(() => submit(data));
  }}>
    {children}
    {state.error && <p role="alert" className="danger">{state.error}</p>}
    {state.saved && !pending && <p role="status">Saved.</p>}
    <div className={backSubmit || backHref ? 'setup-actions' : 'row'}>
      {(backSubmit || backHref) && (backSubmit
        ? <button className="button" type="submit" name="direction" value="back" formNoValidate disabled={pending}>Back</button>
        : <Link className="button" href={backHref!}>Back</Link>)}
      <button className={danger ? 'button danger' : secondary ? 'button' : 'button primary'} disabled={pending}>{pending ? 'Saving…' : label}</button>
    </div>
  </form>;
}
