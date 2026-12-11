import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SubjectCards, SubjectTabLinks, TopicCards, subjectTabs, tabKeys } from '../src/components/subject-view';

describe('shared Subject page presentation', () => {
  it('uses the demo tab order with Topics first, as links for the personal workspace', () => {
    expect(subjectTabs).toEqual(['Topics', 'Knowledge Map', 'Materials', 'Study']);
    const html = renderToStaticMarkup(createElement(SubjectTabLinks, { value: 'Topics', hrefFor: view => `/account/subjects?subject=s&tab=${view}` }));
    expect([...html.matchAll(/>([A-Za-z ]+)<\/a>/g)].map(match => match[1])).toEqual([...subjectTabs]);
    expect(html).toContain('aria-current="page" href="/account/subjects?subject=s&amp;tab=topics">Topics');
    expect(tabKeys['Knowledge Map']).toBe('map');
  });

  it('shows unassessed subjects honestly and only demo mastery as a percentage', () => {
    const personal = renderToStaticMarkup(createElement(SubjectCards, { items: [{ id: 'bio', name: 'Biology', colour: 'mint', mastery: null }], selected: 'bio', hrefFor: id => `/account/subjects?subject=${id}` }));
    expect(personal).toContain('Not assessed');
    expect(personal).not.toMatch(/%/);
    expect(personal).toContain('aria-current="page"');
    const demo = renderToStaticMarkup(createElement(SubjectCards, { items: [{ id: 'biology', name: 'Biology', colour: 'mint', mastery: 72 }], selected: 'biology', onSelect: () => {} }));
    expect(demo).toContain('72% estimated mastery');
    expect(demo).toContain('aria-pressed="true"');
  });

  it('renders the same topic cards with resource actions, and an honest empty state', () => {
    const html = renderToStaticMarkup(createElement(TopicCards, { colour: 'mint', empty: 'No topics yet.', topics: [{
      id: 't1', title: 'Gene Expression', summary: 'Transcription and translation.',
      actions: createElement('a', { href: '/account/study?subject=s&topic=t1&activity=notes' }, 'Open notes'),
    }] }));
    expect(html).toContain('class="reading tone-mint"');
    expect(html).toContain('<h3>Gene Expression</h3>');
    expect(html).toContain('activity=notes');
    expect(renderToStaticMarkup(createElement(TopicCards, { colour: 'mint', empty: 'No topics yet.', topics: [] }))).toContain('No topics yet.');
  });
});
