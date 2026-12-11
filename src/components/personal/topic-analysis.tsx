'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Sparkles } from 'lucide-react';
import { State } from '@/components/ui';
import { TopicReview } from '@/components/topic-review';
import type { Material } from '@/lib/materials/types';
import { analysisParts, type AnalysisPart } from '@/lib/analysis/outline';
import { analysisLimits, type AnalysisAvailability, type AnalysisRun, type Confirmation, type ExistingTopic, type SourceView } from '@/lib/analysis/model';

type Review = { run: AnalysisRun; sources: SourceView[] };
const labels = { analysing: 'Analysing materials', review: 'Ready for review', confirmed: 'Confirmed', failed: 'Analysis failed' };
type Allowance = { limit: number; used: number; availableAt: string | null };
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
// Each message matches one recorded failure; anything unrecognised gets the generic wording.
const failures: Record<string, string> = {
  truncated: 'The response was incomplete. Try analysing a smaller page range. No topics were saved.',
  sources: 'Some suggestions could not be validated against your learning materials. No topics were saved.',
  schema: 'Some suggestions could not be validated against your learning materials. No topics were saved.',
  invalid_json: 'The response could not be read. No topics were saved.',
  invalid: 'The suggestions could not be verified against these sources. No topics were saved.',
  unavailable: 'The analysis service could not complete the request. No topics were saved.',
  rate_limit: 'The analysis service is busy. Try again later. No topics were saved.',
  not_sent: 'The analysis could not be started, so it did not count towards your limit.',
  interrupted: 'Analysis did not finish. Check the history before requesting a new run.',
};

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
  const [allowance, setAllowance] = useState<Allowance | null>(null);
  const active = useRef(false);
  const ready = documents.filter(document => document.status === 'ready');
  const selection = selected.filter(id => ready.some(document => document.id === id));
  // Lower-bound estimate: stored chunks overlap, so the server's exact check can only be stricter.
  const selectedCharacters = ready.filter(document => selection.includes(document.id)).reduce((total, document) => total + (document.character_count ?? 0), 0);
  const oversized = selectedCharacters > analysisLimits.sourceCharacters;
  const sizeLabel = (characters: number | null) => characters === null ? '' : characters > analysisLimits.sourceCharacters ? ' · long document, analysed in parts' : '';
  // A single long PDF can be analysed one page range at a time instead of being rejected.
  const single = selection.length === 1 ? ready.find(document => document.id === selection[0]) : undefined;
  const long = oversized && single?.media_type === 'application/pdf' ? single : undefined;
  const oversizedPdfInGroup = oversized && !long && ready.some(document => selection.includes(document.id) && document.media_type === 'application/pdf' && (document.character_count ?? 0) > analysisLimits.sourceCharacters);
  const [parts, setParts] = useState<{ document: string; items: AnalysisPart[] } | { document: string; error: string }>();
  const [part, setPart] = useState<AnalysisPart>();
  const currentParts = long && parts?.document === long.id ? parts : undefined;
  const chosenPart = long && part && currentParts && 'items' in currentParts && currentParts.items.includes(part) ? part : undefined;
  const blocked = oversized && !chosenPart;

  const request = useCallback(async <T,>(params: string, method = 'GET', body?: object): Promise<T> => {
    const response = await fetch(`/account/materials/analysis?subject=${subject}${params}`, {
      cache: 'no-store', method, ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
    });
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.limit === 'daily' && data.availableAt
        ? `Analysis limit reached. Your next analysis is available at ${when(data.availableAt)}.`
        : data.error || 'Topic analysis is unavailable.');
    }
    return data;
  }, [subject]);

  const refresh = useCallback(async () => {
    try {
      const result = await request<{ runs: AnalysisRun[]; allowance?: Allowance | null }>('');
      setRuns(result.runs);
      setAllowance(result.allowance ?? null);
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

  useEffect(() => {
    if (!open || !long || parts?.document === long.id) return;
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch(`/account/materials/api?subject=${subject}&action=preview&id=${long.id}`, { cache: 'no-store' });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'This document’s pages could not be loaded.');
        if (!cancelled) setParts({ document: long.id, items: analysisParts(data.chunks ?? []) });
      } catch (cause) {
        if (!cancelled) setParts({ document: long.id, error: cause instanceof Error ? cause.message : 'This document’s pages could not be loaded.' });
      }
    })();
    return () => { cancelled = true; };
  }, [open, long, parts, subject]);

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
        const result = await request<{ id: string }>('&action=analyse', 'POST', { documents: selection, repeat, ...(chosenPart ? { pages: { from: chosenPart.from, to: chosenPart.to } } : {}) });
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
          <span>{item.title}<span className="quiet">{sizeLabel(item.character_count)}</span></span>
        </label>)}
      </fieldset>}
      {availability !== 'enabled' && <p>New analyses aren’t available right now. Your saved reviews and knowledge map remain available.</p>}
      {availability === 'enabled' && oversized && !long && <State kind="error">This selection is longer than one analysis can read ({selectedCharacters.toLocaleString('en-GB')} of {analysisLimits.sourceCharacters.toLocaleString('en-GB')} characters). Nothing is cut off automatically. {oversizedPdfInGroup ? 'Select the long PDF on its own to analyse it in parts.' : 'Choose fewer materials, or paste the section you want analysed as a separate material.'}</State>}
      {availability === 'enabled' && long && !currentParts && <State kind="loading">Finding the parts of this document…</State>}
      {availability === 'enabled' && currentParts && 'error' in currentParts && <State kind="error">{currentParts.error}</State>}
      {availability === 'enabled' && currentParts && 'items' in currentParts && <fieldset className="stack review-selection">
        <legend>Choose which pages to analyse</legend>
        <p className="quiet">This document is too long for one analysis, so it’s split into parts at section headings where possible. Analyse the parts one at a time and confirm each review: later parts build on the topics you’ve already added.</p>
        {currentParts.items.map(item => <label key={`${item.from}-${item.to}`} className="row review-check">
          <input type="radio" name="analysis-part" checked={chosenPart === item} disabled={!!busy || !item.fits} onChange={() => setPart(item)} />
          <span>{item.from === item.to ? `Page ${item.from}` : `Pages ${item.from}–${item.to}`}{item.sections.length > 0 && <span className="quiet"> · {item.sections.join(', ')}</span>}{!item.fits && <span className="quiet"> · too long to analyse on its own</span>}</span>
        </label>)}
      </fieldset>}
      {availability === 'enabled' && ready.length > 0 && <p className="quiet">Selected source text is sent to an external AI service when you request analysis. Review its suggestions before adding them to your map.</p>}
      {availability === 'enabled' && ready.length > 0 && <div className="row wrap">
        <button className="button primary" disabled={!selection.length || blocked || !!busy || pending || !historyLoaded || !!historyError} onClick={() => analyse(false)}>Analyse selected materials</button>
        {runs.length > 0 && <button className="button" disabled={!selection.length || blocked || !!busy || pending || !!historyError} onClick={() => analyse(true)}>Request a new analysis</button>}
      </div>}
      {availability === 'enabled' && ready.length > 0 && allowance && <p className="quiet">{allowance.used < allowance.limit
        ? `${allowance.limit - allowance.used} of ${allowance.limit} analyses available today.`
        : allowance.availableAt ? `No analyses left for now. Your next analysis is available at ${when(allowance.availableAt)}.` : 'No analyses left for now.'}</p>}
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
          {item.status === 'confirmed' && <><a className="text-link" href={`/account/subjects?subject=${subject}&tab=map`}>View knowledge map</a> <a className="text-link" href={`/account/study?subject=${subject}&diagnostic=1`}>Take an optional diagnostic</a></>}
        </div>)}
      </div>}
      {review?.run.status === 'failed' && <State kind="error">{failures[review.run.failure ?? ''] ?? 'Analysis did not finish. Check the history before requesting a new run.'}</State>}
      {review?.run.status === 'review' && review.run.draft && <TopicReview key={review.run.id} run={review.run.id} draft={review.run.draft}
        sources={review.sources} existing={topics} count={review.run.document_count} onConfirm={confirm} busy={!!busy} />}
    </div>}
  </details>;
}
