'use client';

import Link from 'next/link';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState, type KeyboardEvent } from 'react';
import { Progress, State } from './ui';
import { ratings, type Rating } from '@/lib/learning';
import { deckProgress, nextUnrated } from '@/lib/flashcards';
import type { SourceView } from '@/lib/learning-resources/model';

export type ReviewCard = { id: string; front: string; back: string; sources?: SourceView[]; topic?: string };

// One review surface for the demo and personal decks. Ratings are one per card per session.
export function FlashcardReview({ cards, rated, onRate, onRevisit, busy, completion }: {
  cards: ReviewCard[]; rated: Record<string, Rating>; onRate: (card: string, rating: Rating) => void;
  onRevisit?: () => void; busy?: boolean; completion?: React.ReactNode;
}) {
  const [cursor, setCursor] = useState<number | null>(null);
  const [revealed, setRevealed] = useState(false);
  const progress = deckProgress(cards, rated);
  const first = nextUnrated(cards, rated);
  const index = cursor ?? first;
  const card = cards[index];
  const current = card && rated[card.id];
  function go(next: number | null) { setCursor(next); setRevealed(false); }
  function rate(rating: Rating) {
    if (!card || current || busy) return;
    onRate(card.id, rating);
    const next = nextUnrated(cards, { ...rated, [card.id]: rating }, index);
    go(next >= 0 ? next : null);
  }
  function keys(event: KeyboardEvent<HTMLDivElement>) {
    if ((event.target as HTMLElement).closest('input, textarea, select')) return;
    if (event.key === 'ArrowLeft' && card && index > 0) { event.preventDefault(); go(index - 1); }
    else if (event.key === 'ArrowRight' && card && index < cards.length - 1) { event.preventDefault(); go(index + 1); }
    else if (revealed && /^[1-4]$/.test(event.key)) { event.preventDefault(); rate(ratings[Number(event.key) - 1]); }
  }
  return <div className="stack activity-content" onKeyDown={keys}>
    <div className="row spread wrap"><h3>Flashcard review</h3><span className="quiet">{progress.reviewed}/{progress.total} reviewed</span></div>
    <Progress value={progress.percent} label="Flashcards reviewed" />
    {!card ? <>
      {completion ?? <State kind="success">Review complete. You rated {progress.reviewed} cards. {Object.values(rated).filter(rating => rating === 'Again').length} marked for future review.</State>}
      <button className="button" onClick={() => { onRevisit?.(); go(0); }}>Revisit cards</button>
    </> : <>
      <button className="flashcard" aria-pressed={revealed} aria-live="polite" onClick={() => setRevealed(!revealed)}>
        <small>Card {index + 1} of {cards.length}{card.topic ? ` · ${card.topic}` : ''} · {revealed ? 'Answer' : 'Question'}</small>
        <strong key={`${card.id}-${revealed}`}>{revealed ? card.back : card.front}</strong>
        <span>{revealed ? 'Show question' : 'Reveal answer'}</span>
      </button>
      {revealed && !!card.sources?.length && <p className="quiet">Source · {card.sources.map(source => source.removed ? `${source.title} (removed)` : `${source.title}, ${source.location}`).join('; ')}
        {card.sources.some(source => source.href && !source.removed) && <> · <Link className="text-link" href={card.sources.find(source => source.href && !source.removed)!.href!}>Open</Link></>}</p>}
      {current && <p className="quiet">Rating · {current}</p>}
      {revealed && !current && <div className="row wrap" aria-label="Rate this card">{ratings.map((rating, position) =>
        <button key={rating} className="button" disabled={busy} aria-keyshortcuts={String(position + 1)} onClick={() => rate(rating)}>{rating}</button>)}</div>}
      <div className="row spread wrap">
        <button className="button small" disabled={index === 0} onClick={() => go(index - 1)}><ChevronLeft size={16} /> Previous card</button>
        {index < cards.length - 1 ? <button className="button small" onClick={() => go(index + 1)}>Next card <ChevronRight size={16} /></button>
          : first < 0 && <button className="button small" onClick={() => go(null)}>Review summary</button>}
      </div>
      <p className="quiet">Keyboard: Space or Enter flips the card, 1–4 rates it, and the arrow keys move between cards.</p>
    </>}
  </div>;
}
