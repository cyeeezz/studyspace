import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SubjectCards, SubjectStudyActions, SubjectTabLinks, TopicCards, subjectTabs, tabKeys } from '../src/components/subject-view';
import { SessionHeading, StudyHead, StudyModeLinks, studyModes } from '../src/components/study-layout';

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

describe('shared Study page presentation', () => {
  it('gives the personal workspace the demo heading, Guided and Free study switch and session heading', () => {
    expect(studyModes).toEqual(['Guided study', 'Free study']);
    const head = renderToStaticMarkup(createElement(StudyHead, { switcher: createElement(StudyModeLinks, { value: 'Free study', hrefFor: mode => `/account/study?mode=${mode}` }) }));
    expect(head).toContain('<h1>Study</h1>');
    expect(head).toContain('Work through a session or practise a topic independently.');
    expect(head).toContain('href="/account/study?mode=guided">Guided study');
    expect(head).toContain('aria-current="page" href="/account/study?mode=free">Free study');
    const heading = renderToStaticMarkup(createElement(SessionHeading, { colour: 'mint', subject: 'Biology', label: 'Guided session', title: 'Cell Structure' }));
    expect(heading).toContain('session-heading tone-mint');
    expect(heading).toContain('Biology · Guided session');
  });

  it('uses the same Study tab wording on demo and personal Subject pages', () => {
    const demo = renderToStaticMarkup(createElement(SubjectStudyActions, { studyHref: '/study?subject=biology', diagnosticHref: '/study?diagnostic=1', diagnosticLabel: 'Try a sample diagnostic' }));
    const personal = renderToStaticMarkup(createElement(SubjectStudyActions, { studyHref: '/account/study?mode=free&subject=s', diagnosticHref: '/account/study?subject=s&diagnostic=1', diagnosticLabel: 'Take a diagnostic' }));
    for (const html of [demo, personal]) { expect(html).toContain('Open free study with this subject selected.'); expect(html).toContain('Open subject study'); }
  });
});
