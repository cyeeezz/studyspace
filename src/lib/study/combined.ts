// Combined Free study: several topics of one subject studied together. Pure helpers shared by the demo and personal
// study pages, so both choose topics, order cards and build the session the same way.

export const combinedLimit = 8;

// The topics named in ?topics=a,b,c that belong to the subject, in the subject's own order, without repeats and at
// most combinedLimit. Fewer than two means there is nothing to combine.
export function combinedTopics<T extends { id: string }>(value: string | null | undefined, topics: T[]): T[] {
  const wanted = new Set((value ?? '').split(',').map(item => item.trim()).filter(Boolean));
  const chosen = topics.filter(item => wanted.has(item.id)).slice(0, combinedLimit);
  return chosen.length >= 2 ? chosen : [];
}

export const combinedHref = (base: string, ids: string[]) => `${base}${base.includes('?') ? '&' : '?'}topics=${ids.join(',')}`;

// Mixes several decks by taking one card from each in turn, so a review moves between topics while keeping each
// deck's own order. The order is deterministic, so a resumed session shows the same sequence.
export function combinedCards<T>(decks: T[][]): T[] {
  const result: T[] = [];
  const longest = Math.max(0, ...decks.map(deck => deck.length));
  for (let index = 0; index < longest; index += 1) for (const deck of decks) if (index < deck.length) result.push(deck[index]);
  return result;
}

// The demo's combined resource: each topic's notes under its own heading, the cards mixed, and every question. Sample
// card and question IDs repeat between topics, so they are prefixed with the topic to stay unique in the session.
export function combineResources<R extends { topicId: string; notes: string; code?: string; cards: { id: string }[]; questions: { id: string }[]; objective: string }>(
  items: { title: string; resource: R }[],
): R | undefined {
  if (!items.length) return undefined;
  const notes = items.map(({ title, resource }) => `## ${title}\n\n${resource.notes.replace(/^## /gm, '### ')}${resource.code ? `\n\n\`\`\`\n${resource.code}\n\`\`\`` : ''}`).join('\n\n');
  return {
    ...items[0].resource,
    topicIds: items.map(({ resource }) => resource.topicId),
    objective: `Combined study of ${items.map(item => item.title).join(', ')}.`,
    notes, code: undefined,
    cards: combinedCards(items.map(({ title, resource }) => resource.cards.map(card => ({ ...card, id: `${resource.topicId}:${card.id}`, topic: title })))),
    questions: items.flatMap(({ resource }) => resource.questions.map(question => ({ ...question, id: `${resource.topicId}:${question.id}` }))),
  };
}
