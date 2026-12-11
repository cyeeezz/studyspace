'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Sparkles } from 'lucide-react';
import { State } from '@/components/ui';
import { TopicReview } from '@/components/topic-review';
import type { Material } from '@/lib/materials/types';
import { analysisLimits, type AnalysisAvailability, type AnalysisRun, type Confirmation, type ExistingTopic, type SourceView } from '@/lib/analysis/model';

type Review = { run: AnalysisRun; sources: SourceView[] };
const labels = { analysing: 'Analysing materials', review: 'Ready for review', confirmed: 'Confirmed', failed: 'Analysis failed' };

export function TopicAnalysis({ subject, documents, topics, availability }: {
  subject: string; documents: Material[]; topics: ExistingTopic[]; availability: AnalysisAvailability;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<string[]>([]);
  const [runs, setRuns] = useState<AnalysisRun[]>([]);
  const [review, setReview] = useState<Review>();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [historyError, setHistoryError] = useState('');
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const active = useRef(false);
  const ready = documents.filter(document => document.status === 'ready');
  const selection = selected.filter(id => ready.some(document => document.id === id));

  const request = useCallback(async <T,>(params: string, method = 'GET', body?: object): Promise<T> => {
    const response = await fetch(`/account/materials/analysis?subject=${subject}${params}`, {
      cache: 'no-store', method, ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Topic analysis is unavailable.');
    return data;
  }, [subject]);

  const refresh = useCallback(async () => {
    try {
      const result = await request<{ runs: AnalysisRun[] }>('');
      setRuns(result.runs);
      setHistoryLoaded(true);
      setHistoryError('');
    } catch (cause) {
      setHistoryError(cause instanceof Error ? cause.message : 'Analysis history could not be loaded.');
    }
  }, [request]);

  useEffect(() => {
    if (!open) return;
    const handle = window.setTimeout(() => { void refresh(); }, 0);
    return () => window.clearTimeout(handle);
  }, [open, refresh]);

  const pending = runs.some(run => run.status === 'analysing');
  useEffect(() => {
    if (!open || !pending) return;
    const handle = window.setInterval(() => { void refresh(); }, 3000);
    return () => window.clearInterval(handle);
  }, [open, pending, refresh]);

  async function run(message: string, action: () => Promise<void>) {
    if (active.current) return;
    active.current = true;
    setError('');
    setBusy(message);
    try { await action(); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Topic analysis is unavailable.'); }
    finally { active.current = false; setBusy(''); }
  }

  function analyse(repeat: boolean) {
    void run('Analysing selected materials…', async () => {
      try {
        const result = await request<{ id: string }>('&action=analyse', 'POST', { documents: selection, repeat });
        setReview(await request<Review>(`&run=${result.id}`));
      } finally {
        await refresh();
      }
    });
  }

  function confirm(value: Confirmation) {
    void run('Saving selected topics…', async () => {
      await request('&action=confirm', 'POST', value);
      setReview(undefined);
      router.refresh();
      await refresh();
    });
  }

  return <details className="personal-edit material-analysis" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary><Sparkles size={16} aria-hidden="true" /> Analyse materials</summary>
    {open && <div className="stack">
      {!ready.length && <State>Upload or paste learning material and wait for it to be ready before analysing it.</State>}
      {ready.length > 0 && <fieldset className="stack review-selection"><legend>Choose up to {analysisLimits.documents} ready documents</legend>
        {ready.map(item => <label key={item.id} className="row review-check">
          <input type="checkbox" checked={selection.includes(item.id)} disabled={!!busy || (!selection.includes(item.id) && selection.length >= analysisLimits.documents)}
            onChange={() => setSelected(selection.includes(item.id) ? selection.filter(id => id !== item.id) : [...selection, item.id])} />
          <span>{item.title}</span>
        </label>)}
      </fieldset>}
      {availability === 'paused' && <p>New analyses are paused in this environment. Saved reviews remain available.</p>}
      {availability === 'unconfigured' && <p>New analyses need a valid server inference configuration. Saved reviews remain available.</p>}
      {availability === 'enabled' && ready.length > 0 && <p className="quiet">Selected source text is sent to an external AI service when you request analysis. Review its suggestions before adding them to your map.</p>}
      {availability === 'enabled' && ready.length > 0 && <div className="row wrap">
        <button className="button primary" disabled={!selection.length || !!busy || pending || !historyLoaded || !!historyError} onClick={() => analyse(false)}>Analyse selected materials</button>
        {runs.length > 0 && <button className="button" disabled={!selection.length || !!busy || pending || !!historyError} onClick={() => analyse(true)}>Request a new analysis</button>}
      </div>}
      {historyError ? <div className="stack">
        <State kind="error">{historyError}</State>
        <button type="button" className="button small" onClick={() => void refresh()}>Retry loading history</button>
      </div> : !historyLoaded ? <State kind="loading">Loading analysis history…</State> :
        !runs.length && <State>No analyses yet. Your saved reviews will appear here.</State>}
      {busy && <State kind="loading">{busy}</State>}
      {error && <State kind="error">{error}</State>}
      {runs.length > 0 && <div className="stack">
        <h3>Analysis history</h3>
        {runs.map(item => <div className="row spread wrap" key={item.id}><span>{labels[item.status]} · {item.document_count} {item.document_count === 1 ? 'document' : 'documents'}</span>
          {item.status === 'review' && <button className="button small" disabled={!!busy} onClick={() => void run('Opening review…', async () => {
            setReview(await request<Review>(`&run=${item.id}`));
          })}>Open review</button>}
          {item.status === 'confirmed' && <a className="text-link" href="#knowledge-map">View knowledge map</a>}
        </div>)}
      </div>}
      {review?.run.status === 'failed' && <State kind="error">{review.run.failure === 'invalid'
        ? 'The suggestions could not be verified against these sources. No topics were saved.'
        : 'Analysis did not finish. Check the history before requesting a new run.'}</State>}
      {review?.run.status === 'review' && review.run.draft && <TopicReview key={review.run.id} run={review.run.id} draft={review.run.draft}
        sources={review.sources} existing={topics} count={review.run.document_count} onConfirm={confirm} busy={!!busy} />}
    </div>}
  </details>;
}
