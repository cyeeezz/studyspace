'use client';

import { useState, type FormEvent } from 'react';
import { demoRoutine, saveDemoRoutine } from '@/lib/demo-routine';
import { readRoutine } from '@/lib/personal-workspace';
import { useDemo } from './provider';
import { RoutineFields } from './personal/routine';

export function DemoRoutine({ onSaved, setup }: { onSaved?: (back: boolean) => void; setup?: boolean }) {
  const { state, update } = useDemo();
  const [error, setError] = useState(false);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter);
    const routine = readRoutine(data);
    if (!routine) { setError(true); return; }
    update(previous => saveDemoRoutine(previous, routine));
    onSaved?.(data.get('direction') === 'back');
  }
  return <form className="stack personal-form" onSubmit={submit}>
    <RoutineFields initial={demoRoutine(state)} />
    {error && <p role="alert">Check the durations and try again.</p>}
    <div className="setup-actions">{setup && <button className="button" name="direction" value="back">Back</button>}
      <button className="button primary">{setup ? 'Continue' : 'Save study routine'}</button>
    </div>
  </form>;
}
