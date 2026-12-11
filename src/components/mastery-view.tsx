import Link from 'next/link';
import { stateFor, type Confidence, type MasteryState, type SubjectSummary, type TopicMastery, type TopicMasteryDetail } from '@/lib/mastery/engine';
import { Progress } from './ui';

// Shared mastery presentation. State, estimate and confidence are always shown together, so a high estimate from
// little evidence keeps its low-confidence label, and unassessed topics never appear as 0%.
export const masterySlug = (state: MasteryState) => state.toLowerCase().replace(/\s+/g, '-');

export const masteryStates: MasteryState[] = ['Unassessed', 'Needs attention', 'Developing', 'Progressing', 'Strong'];

// The dot carries the state colour; the text always names the state, so colour is never the only signal.
export function MasteryBadge({ state, mastery, confidence, sample }: { state: MasteryState; mastery: number | null; confidence?: Confidence | null; sample?: boolean }) {
  return <span className={`mastery-badge mastery-${masterySlug(state)}`}><span className="mastery-dot" aria-hidden="true" />
    {state === 'Unassessed' ? 'Not assessed' : `${state} · ${mastery}%`}{confidence ? ` · ${confidence}` : ''}{sample ? ' · sample' : ''}
  </span>;
}

export function MasteryLegend() {
  return <span className="mastery-legend" role="list" aria-label="Mastery colours">{masteryStates.map(state => <span key={state} role="listitem" className={`mastery-key mastery-${masterySlug(state)}`}>
    <span className="mastery-swatch" aria-hidden="true" />{state === 'Unassessed' ? 'Not assessed' : `${state}${state === 'Needs attention' ? ' 0–39' : state === 'Developing' ? ' 40–59' : state === 'Progressing' ? ' 60–79' : ' 80–100'}`}</span>)}</span>;
}

const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const recallTotal = (view: TopicMastery) => Object.values(view.engagement.recall).reduce((sum, value) => sum + value, 0);

export type MasteryPanelData = TopicMasteryDetail;

export function TopicMasteryPanel({ view, studyHref }: { view: MasteryPanelData; studyHref: (activity: 'notes' | 'flashcards' | 'quiz') => string }) {
  const assessed = view.mastery !== null;
  return <div className="stack mastery-panel">
    {view.parentTitle && <p className="quiet">Part of {view.parentTitle}</p>}
    <dl className="topic-metrics">
      <div><dt>Estimated mastery</dt><dd><MasteryBadge state={view.state} mastery={view.mastery} /></dd></div>
      <div><dt>Evidence</dt><dd>{view.confidence ?? 'None yet'}</dd></div>
      <div><dt>Review</dt><dd>{view.reviewStatus}{view.reviewDue && view.reviewStatus === 'Up to date' ? ` · due ${day(view.reviewDue)}` : ''}</dd></div>
    </dl>
    {view.parent && <p className="quiet">Subtopics · {view.parent.note}{view.parent.mastery !== null ? ` · combined ${view.parent.mastery}%` : ''}</p>}
    {assessed && view.latest && <p>Latest assessment · {view.latest.earned}/{view.latest.max} marks ({view.latest.percent}%) on {day(view.latest.at)}</p>}
    {assessed && <p className="quiet">Coverage · {view.coverage.questions} {view.coverage.questions === 1 ? 'question' : 'questions'} from {view.coverage.assessments} {view.coverage.assessments === 1 ? 'assessment' : 'assessments'}{view.coverage.skills.length ? ` · ${view.coverage.skills.join(', ')}` : ''}</p>}
    {view.revision.length > 0 && <div><h3>Revise next</h3><ul>{view.revision.map((item, index) => <li key={index}>{item.prompt} · {item.earned}/{item.max}</li>)}</ul></div>}
    {(view.engagement.notesReviewed > 0 || view.engagement.flashcardSessions > 0 || recallTotal(view) > 0) && <p className="quiet">
      Study activity (not counted in mastery) · {view.engagement.notesReviewed ? 'notes reviewed' : 'notes not reviewed'}{view.engagement.flashcardSessions ? ` · ${view.engagement.flashcardSessions} flashcard ${view.engagement.flashcardSessions === 1 ? 'session' : 'sessions'}` : ''}
      {recallTotal(view) ? ` · self-rated recall: ${view.engagement.recall.good + view.engagement.recall.easy} good or easy, ${view.engagement.recall.again + view.engagement.recall.hard} again or hard` : ''}</p>}
    <details className="personal-edit"><summary>How this is estimated</summary><p>{view.explanation}</p>
      <p className="quiet">Estimates use marked assessment answers only, weighted by difficulty and how recent the attempt is. They are a guide, not a measure of exam readiness.</p></details>
    <div className="row wrap" aria-label="Open study resources">
      <Link className="button small" href={studyHref('notes')}>Notes</Link><Link className="button small" href={studyHref('flashcards')}>Flashcards</Link>
      <Link className="button small" href={studyHref('quiz')}>{assessed ? 'Quiz' : 'Take a quiz'}</Link>
    </div>
  </div>;
}

// The subject detail bar, coloured by state, with its label underneath (both workspaces).
export function SubjectMasteryBar({ value, label }: { value: number; label: string }) {
  return <div className={`stack compact-gap mastery-progress mastery-${masterySlug(stateFor(value))}`}><Progress value={value} label="Estimated mastery" /><small className="quiet">{label}</small></div>;
}

// Subject rows: estimated mastery with a state-coloured bar, and coverage stated separately. A subject without marked
// answers reads Not assessed and has no bar, so it never looks like 0%.
export function SubjectMasteryList({ subjects }: { subjects: { id: string; name: string; summary?: SubjectSummary }[] }) {
  return <ul className="subject-mastery list-clean">{subjects.map(({ id, name, summary }) => {
    const value = summary?.mastery ?? null;
    const state = value === null ? 'Unassessed' : stateFor(value);
    return <li key={id} className={`mastery-${masterySlug(state)}`}>
      <div className="row spread"><strong>{name}</strong><span className="mastery-text"><span className="mastery-dot" aria-hidden="true" />{value === null ? 'Not assessed' : `${state} · ${value}%`}</span></div>
      {value !== null && <div className="mastery-progress"><Progress value={value} label={`${name} estimated mastery`} /></div>}
      <small className="quiet">{summary?.topics ? `${summary.assessedTopics} of ${summary.topics} ${summary.topics === 1 ? 'topic' : 'topics'} assessed` : 'No topics yet'}</small>
    </li>;
  })}</ul>;
}

// Home and Profile summary: assessment-based progress per subject and the topics most in need of work. Unassessed
// topics are counted separately so they are never presented as weak.
export function MasterySummary({ subjects, topics, topicHref, limit = 4 }: {
  subjects: { id: string; name: string; summary?: SubjectSummary }[]; limit?: number;
  topics: { topicId: string; subjectId: string; title: string; state: MasteryState; mastery: number | null; confidence: Confidence | null }[];
  topicHref: (subject: string, topic: string) => string;
}) {
  const weak = topics.filter(topic => topic.state === 'Needs attention' || topic.state === 'Developing').sort((a, b) => (a.mastery ?? 0) - (b.mastery ?? 0)).slice(0, limit);
  const unassessed = topics.filter(topic => topic.mastery === null).length;
  return <div className="stack">
    {subjects.length > 0 && <SubjectMasteryList subjects={subjects} />}
    {weak.length > 0 && <div className="stack compact-gap"><h3>Topics to revise</h3><ul className="list-clean revise-list">{weak.map(topic => <li key={topic.topicId}>
      <Link className="text-link" href={topicHref(topic.subjectId, topic.topicId)}>{topic.title}</Link> <MasteryBadge state={topic.state} mastery={topic.mastery} confidence={topic.confidence} /></li>)}</ul></div>}
    {unassessed > 0 && <p className="quiet">{unassessed} {unassessed === 1 ? 'topic has' : 'topics have'} no assessment yet. A quiz or diagnostic will show how well you know {unassessed === 1 ? 'it' : 'them'}.</p>}
  </div>;
}
