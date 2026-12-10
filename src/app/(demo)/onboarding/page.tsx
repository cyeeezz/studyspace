'use client';
import Link from 'next/link';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useState } from 'react';
import { Progress, State } from '@/components/ui';
import { useDemo } from '@/components/provider';

const steps = ['Study availability', 'First subject', 'Notes and diagnostic', 'Plan preview'];
export default function Onboarding() {
  const { state, update } = useDemo();
  const [step, setStep] = useState(0);
  const [daily, setDaily] = useState(state.availability);
  const [weekly, setWeekly] = useState(240);
  const [duration, setDuration] = useState(state.duration);
  const [name, setName] = useState('');
  const [exam, setExam] = useState('');
  const [file, setFile] = useState('');
  const [diagnostic, setDiagnostic] = useState(false);
  const [done, setDone] = useState(false);
  const suggested = Math.min(daily, weekly, duration);
  return <div className="narrow"><div className="page-head"><h1>Setup preview</h1><p>Try the onboarding flow with demo data.</p></div><section className="card stack">
    <Progress value={done ? 100 : (step + 1) * 25} label="Setup preview progress" />
    {done ? <><State kind="success">Demo setup saved. Your subject is ready to view.</State><Link href="/" className="button primary">Go to Home <ArrowRight size={17} /></Link></> :
    <form className="stack" onSubmit={event => { event.preventDefault(); if (step < 3) { setStep(step + 1); return; } update(data => ({ ...data, availability: daily, duration, subjects: [...data.subjects, { id: crypto.randomUUID(), name: name.trim(), exam, colour: 'blue', mastery: null, topics: [] }] })); setDone(true); }}>
      <h2>{steps[step]}</h2>
      {step === 0 && <><label>Daily study minutes<input type="number" value={daily} onChange={event => setDaily(event.target.valueAsNumber || 0)} min="0" max="1440" required /></label><label>Weekly study minutes<input type="number" value={weekly} onChange={event => setWeekly(event.target.valueAsNumber || 0)} min="0" max="10080" required /></label><label>Preferred session minutes<input type="number" value={duration} onChange={event => setDuration(event.target.valueAsNumber || 0)} min="5" max="180" required /></label></>}
      {step === 1 && <><label>Subject name<input value={name} onChange={event => setName(event.target.value)} required pattern=".*\S.*" maxLength={60} /></label><label>Exam date (optional)<input type="date" value={exam} onChange={event => setExam(event.target.value)} /></label></>}
      {step === 2 && <><label>Notes file (optional)<input type="file" accept=".pdf,.txt" onChange={event => setFile(event.target.files?.[0]?.name ?? '')} /></label>{file && <p>Selected: {file}</p>}<label className="check-label"><input type="checkbox" checked={diagnostic} onChange={event => setDiagnostic(event.target.checked)} /> Include optional diagnostic in the preview</label><p>File contents stay on your device. This preview does not run a diagnostic.</p></>}
      {step === 3 && <div className="reading"><h3>{name}</h3><p>{suggested ? `Example first session · ${suggested} min` : 'No session fits your availability.'}</p><p>{diagnostic ? 'Diagnostic selected' : 'Diagnostic skipped'}{file ? ` · ${file}` : ''}</p><p>Confirmation saves the demo subject and daily preferences. The example session is illustrative.</p></div>}
      <div className="row spread wrap">{step > 0 ? <button type="button" className="button" onClick={() => setStep(step - 1)}><ArrowLeft size={17} /> Back</button> : <Link className="button" href="/">Exit preview</Link>}<button className="button primary">{step === 3 ? 'Confirm preview' : 'Continue'} <ArrowRight size={17} /></button></div>
    </form>}</section></div>;
}
