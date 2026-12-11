import { describe, expect, it } from 'vitest';
import { combineResources, combinedCards, combinedHref, combinedTopics } from '@/lib/study/combined';
import { demoResources } from '@/lib/resources';
import { generateAssessmentSchema } from '@/lib/assessments/model';

const topics = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'].map(id => ({ id, title: id.toUpperCase() }));

describe('combined free study', () => {
  it('keeps only the subject’s topics, in subject order, without repeats, up to eight', () => {
    expect(combinedTopics('c,a,a,zz', topics).map(item => item.id)).toEqual(['a', 'c']);
    expect(combinedTopics('a', topics)).toEqual([]);
    expect(combinedTopics('', topics)).toEqual([]);
    expect(combinedTopics(undefined, topics)).toEqual([]);
    expect(combinedTopics(topics.map(item => item.id).join(','), topics)).toHaveLength(8);
  });

  it('builds the combined address', () => {
    expect(combinedHref('/account/study?mode=free&subject=s', ['a', 'b'])).toBe('/account/study?mode=free&subject=s&topics=a,b');
    expect(combinedHref('/study', ['a', 'b'])).toBe('/study?topics=a,b');
  });

  it('mixes decks one card at a time, keeping each deck’s order', () => {
    expect(combinedCards([[1, 2, 3], [10], [20, 21]])).toEqual([1, 10, 20, 2, 21, 3]);
    expect(combinedCards([])).toEqual([]);
  });

  it('combines demo resources with headed notes and unique cards and questions', () => {
    const pair = demoResources.filter(item => item.subjectId === demoResources[0].subjectId).slice(0, 2);
    expect(pair).toHaveLength(2);
    const combined = combineResources(pair.map((resource, index) => ({ title: `Topic ${index + 1}`, resource })))!;
    expect(combined.notes).toContain('## Topic 1');
    expect(combined.notes).toContain('## Topic 2');
    expect(combined.cards).toHaveLength(pair[0].cards.length + pair[1].cards.length);
    expect(new Set(combined.cards.map(card => card.id)).size).toBe(combined.cards.length);
    expect(combined.questions).toHaveLength(pair[0].questions.length + pair[1].questions.length);
    expect(new Set(combined.questions.map(question => question.id)).size).toBe(combined.questions.length);
    expect(combineResources([])).toBeUndefined();
  });

  it('allows a combined quiz with at least one question per topic', () => {
    const ids = ['8f9c6c7e-0d39-4a7d-9a76-6a0d0a6f0c11', '8f9c6c7e-0d39-4a7d-9a76-6a0d0a6f0c12', '8f9c6c7e-0d39-4a7d-9a76-6a0d0a6f0c13'];
    expect(generateAssessmentSchema.safeParse({ kind: 'quiz', topics: ids, count: 6 }).success).toBe(true);
    expect(generateAssessmentSchema.safeParse({ kind: 'quiz', topics: ids, count: 11 }).success).toBe(false);
  });
});

describe('combined demo quiz', () => {
  it('keeps each question’s own topic', async () => {
    const { defaultQuiz, quizBank } = await import('@/lib/quiz-bank');
    const pair = demoResources.filter(item => item.subjectId === 'biology').slice(0, 2);
    const combined = combineResources(pair.map(resource => ({ title: resource.topicId, resource })))!;
    const topics = new Set(defaultQuiz(combined).map(question => question.topicId));
    expect([...topics].sort()).toEqual(pair.map(item => item.topicId).sort());
    expect(quizBank(combined).length).toBe(quizBank(pair[0]).length + quizBank(pair[1]).length);
  });
});
