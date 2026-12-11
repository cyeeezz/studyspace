import { ratings, type Rating } from './learning';
import type { RecallRating } from './learning-resources/model';

// Shared by the demo and personal decks: the presentation uses capitalised labels, storage uses lower case.
export const toRecall = (rating: Rating) => rating.toLowerCase() as RecallRating;
export const fromRecall = (rating: RecallRating) => ratings.find(item => item.toLowerCase() === rating)!;

export function nextUnrated(cards: { id: string }[], rated: Record<string, unknown>, after = -1) {
  const next = cards.findIndex((card, index) => index > after && !rated[card.id]);
  return next >= 0 ? next : cards.findIndex(card => !rated[card.id]);
}

export function deckProgress(cards: { id: string }[], rated: Record<string, unknown>) {
  const reviewed = cards.filter(card => rated[card.id]).length;
  return { reviewed, total: cards.length, complete: cards.length > 0 && reviewed === cards.length, percent: cards.length ? Math.round(reviewed / cards.length * 100) : 0 };
}
