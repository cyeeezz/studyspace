'use client';

import Link from 'next/link';
import { Check, Sparkles } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { State } from '@/components/ui';
import { FlashcardReview, type ReviewCard } from '@/components/flashcard-review';
import { NotesBody, SourceList } from '@/components/notes-view';
import { ActivityButtons, SessionHeading, type StudyActivity } from '@/components/study-layout';
import { QuizPanel } from './assessments';
import { fromRecall, toRecall } from '@/lib/flashcards';
import { combinedCards } from '@/lib/study/combined';
import type { Colour } from '@/lib/demo';
import type { Rating } from '@/lib/learning';
import type { ResourceKind, TopicResources } from '@/lib/learning-resources/model';

type Activity = 'notes' | 'flashcards' | 'quiz';
const names: Record<Activity, StudyActivity> = { notes: 'Notes', flashcards: 'Flashcards', quiz: 'Quiz' };
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

// A Free study session across several topics of one subject. It only reads saved resources: each topic's notes in
// one page, one deck from the topics' existing flashcards, and a quiz covering exactly these topics. Evidence stays
// per topic (each card and quiz question belongs to its own topic), so mastery and the study plan are unchanged in
// how they count it. Anything missing is generated only when the student presses its button.
export function CombinedStudy({ subject, topics, initial, subjectName, colour }: {
  subject: string; topics: { id: string; title: string }[]; initial?: Activity; subjectName: string; colour: Colour;
}) {
  const [data, setData] = useState<TopicResources[] | null>(null);
  const [activity, setActivity] = useState<Activity>(initial ?? 'notes');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const ids = topics.map(item => item.id).join(',');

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
    try { setData(await Promise.all(ids.split(',').map(topic => request<TopicResources>(`&topic=${topic}`)))); setError(''); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Learning resources are temporarily unavailable.'); }
  }, [request, ids]);
  useEffect(() => { const handle = window.setTimeout(() => { void load(); }, 0); return () => window.clearTimeout(handle); }, [load]);

  async function run(message: string, action: () => Promise<void>) {
    if (busy) return;
    setBusy(message); setError('');
    try { await action(); } catch (cause) { setError(cause instanceof Error ? cause.message : 'This action could not be completed.'); }
    finally { setBusy(''); }
  }
  const generate = (topic: string, kind: ResourceKind) => run(kind === 'notes' ? 'Generating notes…' : 'Generating flashcards…', async () => {
    await request('&action=generate', { topic, kind, regenerate: false });
    await load();
  });

  const heading = <SessionHeading colour={colour} subject={subjectName} label="Free study" title={`${topics.length} topics combined`} detail={topics.map(item => item.title).join(' · ')} />;
  if (!data) return <section className="card lesson stack">{heading}{error ? <State kind="error">{error}</State> : <State kind="loading">Loading learning resources…</State>}</section>;

  const allowance = data[0]?.allowance;
  const allowanceText = allowance && <p className="quiet">{allowance.used < allowance.limit
    ? `${allowance.limit - allowance.used} of ${allowance.limit} generations available today.`
    : allowance.availableAt ? `No generations left for now. Your next generation is available at ${when(allowance.availableAt)}.` : 'No generations left for now.'}</p>;
  const withNotes = data.filter(item => item.notes);
  const reviewed = withNotes.filter(item => item.notes!.sessionCompleted).length;
  const decks = data.filter(item => item.deck && item.deck.cards.length);
  const missingFor = (kind: ResourceKind) => data.filter(item => !(kind === 'notes' ? item.notes : item.deck?.cards.length));
  const statuses: Record<Activity, string> = {
    notes: withNotes.length ? `${reviewed}/${withNotes.length} reviewed` : 'Not generated',
    flashcards: decks.length ? `${decks.reduce((sum, item) => sum + item.deck!.cards.length, 0)} cards · ${decks.length} ${decks.length === 1 ? 'topic' : 'topics'}` : 'Not generated',
    quiz: 'Covers all topics',
  };
  // A topic without this resource: generate it here (one generation, on request) or note that it has no material.
  const missing = (kind: ResourceKind) => {
    const items = missingFor(kind);
    if (!items.length) return null;
    return <div className="reading stack combined-missing"><strong>{items.length === 1 ? `${items[0].topic.title} has` : `${items.length} topics have`} no {kind === 'notes' ? 'notes' : 'flashcards'} yet</strong>
      {items.map(item => <div key={item.topic.id} className="row spread wrap"><span>{item.topic.title}</span>
        {item.sourceCount ? <button className="button small" disabled={!!busy || allowance?.used === allowance?.limit} onClick={() => void generate(item.topic.id, kind)}><Sparkles size={15} /> {kind === 'notes' ? 'Generate notes' : 'Generate flashcards'}</button>
          : <span className="quiet">No linked learning material</span>}</div>)}
      <p className="quiet">Generating uses one AI generation per topic. Selected source text is sent to an external AI service.</p>
      {allowanceText}
    </div>;
  };

  return <section className="card lesson stack" aria-label={`Combined session: ${topics.map(item => item.title).join(', ')}`}>
    {heading}
    <ActivityButtons label="Study resources" items={(['notes', 'flashcards', 'quiz'] as Activity[]).map(item => ({ key: names[item], status: statuses[item], pressed: activity === item, onSelect: () => setActivity(item) }))} />
    {busy && <State kind="loading">{busy}</State>}
    {error && <State kind="error">{error}</State>}

    {activity === 'notes' && <div className="stack">
      {withNotes.map(item => <article key={item.topic.id} className="reading notes-body stack combined-notes">
        <div className="row spread wrap"><h3>{item.topic.title}</h3>
          <Link className="text-link" href={`/account/study?mode=free&subject=${subject}&topic=${item.topic.id}&activity=notes`}>Open on its own</Link></div>
        <NotesBody body={item.notes!.body} sources={item.notes!.sources} />
        <SourceList sources={item.notes!.sources} />
        {item.notes!.sessionCompleted ? <State kind="success">Notes reviewed.</State>
          : <button className="button primary" disabled={!!busy} onClick={() => void run('Saving…', async () => {
            const { session } = await request<{ session: string }>('&action=start', { resource: item.notes!.resource });
            await request('&action=complete', { session });
            await load();
          })}><Check size={16} /> Mark {item.topic.title} as reviewed</button>}
      </article>)}
      {missing('notes')}
    </div>}

    {activity === 'flashcards' && <div className="stack">
      {decks.length > 0 && <CombinedDeck key={decks.map(item => `${item.deck!.resource}-${item.deck!.version}-${item.deck!.session?.id ?? ''}`).join('|')}
        data={decks} request={request} reload={load} setError={setError} busy={!!busy} />}
      {missing('flashcards')}
    </div>}

    {activity === 'quiz' && <QuizPanel subject={subject} topic={topics[0].id} topicTitle={topics[0].title} combined={topics} />}
  </section>;
}

function CombinedDeck({ data, request, reload, setError, busy }: {
  data: TopicResources[]; request: <T>(params: string, body?: object) => Promise<T>; reload: () => Promise<void>; setError: (message: string) => void; busy: boolean;
}) {
  const decks = data.map(item => ({ topic: item.topic.title, deck: item.deck! }));
  const cards: ReviewCard[] = combinedCards(decks.map(item => item.deck.cards.map(card => ({ ...card, topic: item.topic }))));
  const owner = new Map(decks.flatMap(item => item.deck.cards.map(card => [card.id, item.deck] as const)));
  // Each deck keeps its own review session, so ratings count towards that deck's topic.
  const sessions = useRef(new Map(decks.filter(item => item.deck.session && !item.deck.session.completed).map(item => [item.deck.resource, item.deck.session!.id])));
  const [rated, setRated] = useState<Record<string, Rating>>(() => Object.fromEntries(decks.flatMap(item => item.deck.session && !item.deck.session.completed
    ? Object.entries(item.deck.session.ratings).map(([card, rating]) => [card, fromRecall(rating)]) : [])));
  const [saving, setSaving] = useState(false);
  async function rate(card: string, rating: Rating) {
    const deck = owner.get(card);
    if (!deck) return;
    setRated(current => ({ ...current, [card]: rating }));
    setSaving(true);
    try {
      let session = sessions.current.get(deck.resource);
      if (!session) { session = (await request<{ session: string }>('&action=start', { resource: deck.resource })).session; sessions.current.set(deck.resource, session); }
      await request('&action=review', { session, card, rating: toRecall(rating), request: crypto.randomUUID() });
      const next = { ...rated, [card]: rating };
      if (deck.cards.every(item => next[item.id])) await request('&action=complete', { session });
    } catch (cause) {
      setRated(current => { const copy = { ...current }; delete copy[card]; return copy; });
      setError(cause instanceof Error ? cause.message : 'This rating could not be saved.');
    } finally { setSaving(false); }
  }
  return <div className="stack">
    <p className="quiet">{cards.length} cards from {decks.map(item => item.topic).join(', ')}, mixed together. Ratings are saved to each card’s own topic as you go.</p>
    <FlashcardReview cards={cards} rated={rated} onRate={(card, rating) => void rate(card, rating)} busy={saving || busy}
      completion={<div className="stack"><State kind="success">Combined review complete. You rated {Object.keys(rated).length} cards; {Object.values(rated).filter(item => item === 'Again').length} marked Again.</State>
        <div className="row wrap"><button className="button primary" onClick={() => { sessions.current.clear(); setRated({}); void reload(); }}>Study these cards again</button></div></div>} />
  </div>;
}
