'use client';

import Link from 'next/link';
import { ArrowRight, BookOpen, Check, Layers, ListChecks, Pencil, Plus, RefreshCw, Sparkles, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { State } from '@/components/ui';
import { FlashcardReview } from '@/components/flashcard-review';
import { NotesBody, SourceList } from '@/components/notes-view';
import { QuizPanel } from './assessments';
import { fromRecall, toRecall } from '@/lib/flashcards';
import type { Rating } from '@/lib/learning';
import type { DeckView, ResourceKind, TopicResources } from '@/lib/learning-resources/model';

type Activity = 'notes' | 'flashcards' | 'quiz';
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const dated = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

export function ResourceStudy({ subject, topic, initial }: { subject: string; topic: string; initial?: Activity }) {
  const [data, setData] = useState<TopicResources | null>(null);
  const [activity, setActivity] = useState<Activity>(initial ?? 'notes');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  const request = useCallback(async <T,>(params: string, body?: object): Promise<T> => {
    const response = await fetch(`/account/study/resources?subject=${subject}${params}`, {
      cache: 'no-store', method: body ? 'POST' : 'GET', ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(result.limit === 'daily' && result.availableAt
        ? `Generation limit reached. Your next generation is available at ${when(result.availableAt)}.`
        : result.error || 'Learning resources are temporarily unavailable.');
    }
    return result as T;
  }, [subject]);
  const load = useCallback(async () => {
    try { setData(await request<TopicResources>(`&topic=${topic}`)); setError(''); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Learning resources are temporarily unavailable.'); }
  }, [request, topic]);
  useEffect(() => { const handle = window.setTimeout(() => { void load(); }, 0); return () => window.clearTimeout(handle); }, [load]);

  async function run(message: string, action: () => Promise<void>) {
    if (busy) return;
    setBusy(message); setError('');
    try { await action(); } catch (cause) { setError(cause instanceof Error ? cause.message : 'This action could not be completed.'); }
    finally { setBusy(''); }
  }
  const generate = (kind: ResourceKind, regenerate = false) => run(regenerate ? 'Preparing a new version…' : kind === 'notes' ? 'Generating notes…' : 'Generating flashcards…', async () => {
    await request('&action=generate', { topic, kind, regenerate });
    await load();
  });
  const post = (message: string, action: string, body: object) => run(message, async () => { await request(`&action=${action}`, body); await load(); });

  if (!data) return error ? <State kind="error">{error}</State> : <State kind="loading">Loading learning resources…</State>;
  const { notes, deck } = data;
  const deckDone = !!deck && deck.cards.length > 0 && !!deck.session && deck.cards.every(card => deck.session!.ratings[card.id]);
  const statuses: Record<Activity, string> = {
    notes: !notes ? 'Not generated' : notes.sessionCompleted ? 'Reviewed' : 'Ready',
    flashcards: !deck ? 'Not generated' : deck.session ? `${Object.keys(deck.session.ratings).length}/${deck.cards.length} rated` : deck.completedSessions ? 'Reviewed' : `${deck.cards.length} cards`,
    quiz: 'Practice questions',
  };
  const icons = { notes: BookOpen, flashcards: Layers, quiz: ListChecks };
  const allowance = data.allowance && <p className="quiet">{data.allowance.used < data.allowance.limit
    ? `${data.allowance.limit - data.allowance.used} of ${data.allowance.limit} generations available today.`
    : data.allowance.availableAt ? `No generations left for now. Your next generation is available at ${when(data.allowance.availableAt)}.` : 'No generations left for now.'}</p>;
  const noSources = <State>This topic has no linked learning material yet. <Link className="text-link" href={`/account/subjects?subject=${subject}&tab=materials`}>Analyse a document that covers it</Link> to generate resources.</State>;
  const generator = (kind: ResourceKind) => data.sourceCount === 0 ? noSources : <div className="stack">
    <p>{kind === 'notes' ? 'Create revision notes from the material linked to this topic.' : 'Create a flashcard deck from the material linked to this topic.'} Only this topic’s linked passages are used.</p>
    <p className="quiet">Selected source text is sent to an external AI service when you generate. Check the result against your sources.</p>
    <button className="button primary" disabled={!!busy} onClick={() => void generate(kind)}><Sparkles size={16} /> {kind === 'notes' ? 'Generate notes' : 'Generate flashcards'}</button>
    {allowance}
  </div>;

  return <section className="card stack" aria-labelledby="resource-topic">
    <header className="stack"><h2 id="resource-topic">{data.topic.title}</h2>{data.topic.summary && <p>{data.topic.summary}</p>}</header>
    <div className="activity-list" role="group" aria-label="Study resources">{(['notes', 'flashcards', 'quiz'] as Activity[]).map(item => {
      const Icon = icons[item];
      return <button key={item} className="activity-button" aria-pressed={activity === item} onClick={() => setActivity(item)}><Icon size={18} />
        <span><strong>{item === 'notes' ? 'Notes' : item === 'flashcards' ? 'Flashcards' : 'Quiz'}</strong><small>{statuses[item]}</small></span></button>;
    })}</div>
    {busy && <State kind="loading">{busy}</State>}
    {error && <State kind="error">{error}</State>}

    {activity === 'notes' && (!notes ? generator('notes') : <NotesPanel key={`${notes.resource}-${notes.version}`} data={data} busy={!!busy}
      onSave={body => post('Saving notes…', 'save-notes', { resource: notes.resource, baseVersion: notes.version, body })}
      onRegenerate={() => void generate('notes', true)} onApply={run => post('Replacing notes…', 'apply', { run })} onDiscard={run => post('Keeping current notes…', 'discard', { run })}
      onReviewed={() => run('Saving…', async () => {
        const { session } = await request<{ session: string }>('&action=start', { resource: notes.resource });
        await request('&action=complete', { session });
        await load();
      })}
      next={<button className="button primary" onClick={() => setActivity('flashcards')}>Continue to flashcards <ArrowRight size={16} /></button>} allowance={allowance} />)}

    {activity === 'flashcards' && (!deck ? generator('flashcards') : <DeckPanel key={`${deck.resource}-${deck.version}`} subject={subject} deck={deck} done={deckDone} busy={!!busy}
      request={request} reload={load} setError={setError}
      onRegenerate={() => void generate('flashcards', true)} onApply={run => post('Replacing deck…', 'apply', { run })} onDiscard={run => post('Keeping current deck…', 'discard', { run })}
      onSaveCard={(card, front, back) => post('Saving card…', 'save-card', { resource: deck.resource, card, front, back })}
      onDeleteCard={card => post('Deleting card…', 'delete-card', { card })} allowance={allowance} />)}

    {activity === 'quiz' && <QuizPanel subject={subject} topic={topic} topicTitle={data.topic.title} />}
  </section>;
}

function NotesPanel({ data, busy, onSave, onRegenerate, onApply, onDiscard, onReviewed, next, allowance }: {
  data: TopicResources; busy: boolean; onSave: (body: string) => void; onRegenerate: () => void; onApply: (run: string) => void; onDiscard: (run: string) => void;
  onReviewed: () => void; next: React.ReactNode; allowance: React.ReactNode;
}) {
  const notes = data.notes!;
  const [editing, setEditing] = useState(false);
  const [draftBody, setDraftBody] = useState(notes.body);
  return <article className="stack">
    <p className="quiet">Version {notes.version} · {notes.origin === 'edited' ? 'edited by you' : 'generated'} · updated {dated(notes.updatedAt)}</p>
    {notes.draft && <div className="reading stack">
      <strong>A new version is ready.</strong><p>Your current notes stay until you replace them. Earlier versions are kept.</p>
      <details className="personal-edit"><summary>Preview the new version</summary><NotesBody body={notes.draft.body ?? ''} /></details>
      <div className="row wrap"><button className="button primary" disabled={busy} onClick={() => onApply(notes.draft!.run)}>Replace current notes</button>
        <button className="button" disabled={busy} onClick={() => onDiscard(notes.draft!.run)}>Keep current notes</button></div>
    </div>}
    {editing ? <div className="stack resource-editor">
      <label>Notes<textarea value={draftBody} maxLength={60000} onChange={event => setDraftBody(event.target.value)} /></label>
      <p className="quiet">Use ## for headings, - for lists, **bold**, $$ lines around formulas and [1] to cite a listed source. Saving creates a new version.</p>
      <div className="row wrap"><button className="button primary" disabled={busy || !draftBody.trim()} onClick={() => onSave(draftBody)}>Save notes</button>
        <button className="button" disabled={busy} onClick={() => { setEditing(false); setDraftBody(notes.body); }}>Cancel</button></div>
    </div> : <>
      <NotesBody body={notes.body} sources={notes.sources} />
      <SourceList sources={notes.sources} />
      <div className="row wrap">
        {notes.sessionCompleted ? <State kind="success">Notes reviewed.</State> : <button className="button primary" disabled={busy} onClick={onReviewed}><Check size={16} /> Mark as reviewed</button>}
        {notes.sessionCompleted && next}
        <button className="button" disabled={busy} onClick={() => setEditing(true)}><Pencil size={16} /> Edit notes</button>
        {!notes.draft && <button className="button" disabled={busy || data.sourceCount === 0} onClick={() => { if (window.confirm('Generate a new version? Your current notes stay until you choose to replace them.')) onRegenerate(); }}><RefreshCw size={16} /> Regenerate</button>}
      </div>
      {allowance}
    </>}
  </article>;
}

function DeckPanel({ subject, deck, done, busy, request, reload, setError, onRegenerate, onApply, onDiscard, onSaveCard, onDeleteCard, allowance }: {
  subject: string; deck: DeckView; done: boolean; busy: boolean; request: <T>(params: string, body?: object) => Promise<T>; reload: () => Promise<void>;
  setError: (message: string) => void; onRegenerate: () => void; onApply: (run: string) => void; onDiscard: (run: string) => void;
  onSaveCard: (card: string | null, front: string, back: string) => void; onDeleteCard: (card: string) => void; allowance: React.ReactNode;
}) {
  const [mode, setMode] = useState<'study' | 'edit'>('study');
  const [session, setSession] = useState(deck.session?.id ?? null);
  const [rated, setRated] = useState<Record<string, Rating>>(() => Object.fromEntries(Object.entries(deck.session?.ratings ?? {}).map(([card, rating]) => [card, fromRecall(rating)])));
  const [completed, setCompleted] = useState(false);
  const [saving, setSaving] = useState(false);
  const allRated = deck.cards.length > 0 && deck.cards.every(card => rated[card.id]);

  async function ensureSession() {
    if (session) return session;
    const result = await request<{ session: string }>('&action=start', { resource: deck.resource });
    setSession(result.session);
    return result.session;
  }
  async function rate(card: string, rating: Rating) {
    setRated(current => ({ ...current, [card]: rating }));
    setSaving(true);
    try {
      const id = await ensureSession();
      await request('&action=review', { session: id, card, rating: toRecall(rating), request: crypto.randomUUID() });
      const next = { ...rated, [card]: rating };
      if (deck.cards.every(item => next[item.id])) {
        const result = await request<{ completed: boolean }>('&action=complete', { session: id });
        setCompleted(result.completed);
      }
    } catch (cause) {
      setRated(current => { const copy = { ...current }; delete copy[card]; return copy; });
      setError(cause instanceof Error ? cause.message : 'This rating could not be saved.');
    } finally { setSaving(false); }
  }
  async function studyAgain() {
    setSession(null); setRated({}); setCompleted(false);
    await reload();
  }

  return <div className="stack">
    <div className="row spread wrap"><p className="quiet">{deck.cards.length} cards · version {deck.version} · updated {dated(deck.updatedAt)}{deck.completedSessions ? ` · ${deck.completedSessions} completed ${deck.completedSessions === 1 ? 'session' : 'sessions'}` : ''}</p>
      <div className="row wrap"><button className="button small" aria-pressed={mode === 'study'} onClick={() => setMode('study')}>Study</button>
        <button className="button small" aria-pressed={mode === 'edit'} onClick={() => setMode('edit')}><Pencil size={15} /> Edit deck</button></div></div>
    {deck.draft && <div className="reading stack">
      <strong>A new deck is ready.</strong><p>Your current cards and their history stay until you replace them.</p>
      <details className="personal-edit"><summary>Preview {deck.draft.cards?.length ?? 0} new cards</summary><ol className="stack">{deck.draft.cards?.map((card, index) => <li key={index}><strong>{card.front}</strong><br /><span className="quiet">{card.back}</span></li>)}</ol></details>
      <div className="row wrap"><button className="button primary" disabled={busy} onClick={() => onApply(deck.draft!.run)}>Replace current deck</button>
        <button className="button" disabled={busy} onClick={() => onDiscard(deck.draft!.run)}>Keep current deck</button></div>
    </div>}
    {mode === 'study' ? (deck.cards.length ? <FlashcardReview cards={deck.cards} rated={rated} onRate={(card, rating) => void rate(card, rating)} busy={saving || busy}
      completion={<div className="stack">
        <State kind="success">{completed || done ? 'Session complete.' : 'All cards rated.'} You rated {Object.keys(rated).length} cards; {Object.values(rated).filter(item => item === 'Again').length} marked Again.</State>
        <div className="row wrap"><button className="button primary" onClick={() => void studyAgain()}>Study this deck again</button>
          <Link className="button" href={`/account/study?subject=${subject}`}>Back to topics</Link></div>
      </div>}
      onRevisit={() => undefined} /> : <State>This deck has no cards. Add one in Edit deck.</State>)
      : <DeckEditor deck={deck} busy={busy} onSave={onSaveCard} onDelete={onDeleteCard} />}
    {mode === 'study' && !allRated && <p className="quiet">Your ratings are saved as you go, so you can leave and resume this session later.</p>}
    <div className="row wrap">{!deck.draft && <button className="button" disabled={busy} onClick={() => { if (window.confirm('Generate a new deck? Your current cards stay until you choose to replace them.')) onRegenerate(); }}><RefreshCw size={16} /> Regenerate deck</button>}</div>
    {allowance}
  </div>;
}

function DeckEditor({ deck, busy, onSave, onDelete }: { deck: DeckView; busy: boolean; onSave: (card: string | null, front: string, back: string) => void; onDelete: (card: string) => void }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [front, setFront] = useState('');
  const [back, setBack] = useState('');
  const open = (id: string | null, f = '', b = '') => { setEditing(id ?? 'new'); setFront(f); setBack(b); };
  const form = (id: string | null) => <div className="card-editor">
    <label>Question<textarea value={front} maxLength={500} onChange={event => setFront(event.target.value)} /></label>
    <label>Answer<textarea value={back} maxLength={1500} onChange={event => setBack(event.target.value)} /></label>
    <div className="row wrap"><button className="button primary small" disabled={busy || !front.trim() || !back.trim()} onClick={() => { onSave(id, front, back); setEditing(null); }}>Save card</button>
      <button className="button small" onClick={() => setEditing(null)}>Cancel</button></div>
  </div>;
  return <div className="stack">
    {deck.cards.map((card, index) => editing === card.id ? <div key={card.id}>{form(card.id)}</div> : <div key={card.id} className="card-editor">
      <strong>{index + 1}. {card.front}</strong><span>{card.back}</span>
      {card.sources.length > 0 && <small>Source · {card.sources.map(source => source.removed ? `${source.title} (removed)` : `${source.title}, ${source.location}`).join('; ')}</small>}
      {card.sources.length === 0 && card.origin === 'manual' && <small>Added by you</small>}
      <div className="row wrap"><button className="button small" onClick={() => open(card.id, card.front, card.back)}><Pencil size={14} /> Edit</button>
        <button className="button small danger" disabled={busy} onClick={() => { if (window.confirm('Delete this card? Its past ratings are kept.')) onDelete(card.id); }}><Trash2 size={14} /> Delete</button></div>
    </div>)}
    {editing === 'new' ? form(null) : <button className="button" onClick={() => open(null)}><Plus size={16} /> Add a card</button>}
  </div>;
}
