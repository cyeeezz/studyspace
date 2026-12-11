'use client';

import { useState, type FormEvent } from 'react';
import { State } from '@/components/ui';
import type { Confirmation, ExistingTopic, GeneratedAnalysis, SourceView } from '@/lib/analysis/model';

export function TopicReview({ run, draft, sources, existing, count, onConfirm, busy }: {
  run: string; draft: GeneratedAnalysis; sources: SourceView[]; existing: ExistingTopic[];
  count: number; onConfirm: (selection: Confirmation) => void; busy?: boolean;
}) {
  const [selected, setSelected] = useState(draft.topics.map(topic => topic.key));
  const [error, setError] = useState('');
  const bySource = new Map(sources.map(source => [source.id, source]));
  const names = new Map(draft.topics.map(topic => [topic.key, topic.title]));
  const parents = new Map(draft.edges.filter(edge => edge.kind === 'parent').map(edge => [edge.target, edge.source]));
  const relations = draft.edges.map((edge, index) => ({ ...edge, index }))
    .filter(edge => selected.includes(edge.source) && selected.includes(edge.target));

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const string = (name: string) => String(data.get(name) ?? '');
    const topics = draft.topics.filter(topic => selected.includes(topic.key)).map(topic => {
      const destination = string(topic.key + '-target');
      return {
        key: topic.key, title: string(topic.key + '-title'), summary: string(topic.key + '-summary'),
        objectives: string(topic.key + '-objectives'), target: destination.startsWith('merge:') ? null : destination || null,
        mergeInto: destination.startsWith('merge:') ? destination.slice(6) : undefined,
      };
    });
    if (!topics.length) { setError('Select at least one topic to confirm.'); return; }
    if (topics.some(topic => !draft.topics.find(candidate => candidate.key === topic.key)?.sources.every(id => bySource.has(id)))) {
      setError('A selected topic has a missing source. Deselect it or start a new analysis.'); return;
    }
    const edges = relations.filter(edge => data.has('edge-' + edge.index)).map(edge => ({
      source: string('from-' + edge.index), target: string('to-' + edge.index),
      kind: string('kind-' + edge.index) as Confirmation['edges'][number]['kind'],
    }));
    if (edges.some(edge => edge.source === edge.target)) { setError('Choose two different topics for each relationship.'); return; }
    setError('');
    onConfirm({ run, topics, edges });
  }

  return <form className="stack topic-review" onSubmit={save}>
    <div className="row spread wrap">
      <p>{draft.topics.length} suggested {draft.topics.length === 1 ? 'topic' : 'topics'} from {count} {count === 1 ? 'document' : 'documents'}</p>
      <button className="button small" type="button" onClick={() => setSelected(selected.length === draft.topics.length ? [] : draft.topics.map(topic => topic.key))}>
        {selected.length === draft.topics.length ? 'Deselect all' : 'Select all'}
      </button>
    </div>
    {draft.topics.map((topic, index) => {
      const included = selected.includes(topic.key);
      const match = existing.find(item => item.id === topic.existing);
      const parent = parents.get(topic.key);
      return <article className="reading stack" key={topic.key} style={parent ? { marginInlineStart: '1.25rem' } : undefined}>
        <label className="row review-check"><input type="checkbox" checked={included}
          onChange={() => setSelected(included ? selected.filter(key => key !== topic.key) : [...selected, topic.key])} />
          <strong>{topic.title}</strong></label>
        {parent && names.has(parent) && <small>Subtopic of {names.get(parent)}</small>}
        <p>{topic.summary}</p>
        {topic.concepts.length > 0 && <small>Key concepts · {topic.concepts.join(', ')}</small>}
        {match && <small>Possible match · {match.title}. Attach sources or create a separate topic.</small>}
        {topic.sources.map(id => {
          const source = bySource.get(id);
          return <details className="personal-edit" key={id}><summary>{source ? `${source.title} · ${source.location}` : 'Source unavailable'}</summary>
            {source && <p className="review-passage">{source.text}</p>}</details>;
        })}
        <details className="personal-edit"><summary>Edit suggestion or merge</summary>
          <div className="stack">
            <label>Save as<select name={topic.key + '-target'} defaultValue={match?.id ?? ''}>
              <option value="">Create new topic</option>
              {existing.map(item => <option value={item.id} key={item.id}>Attach sources to {item.title}</option>)}
              {draft.topics.slice(0, index).filter(item => selected.includes(item.key)).map(item => <option key={item.key} value={'merge:' + item.key}>Merge into {item.title}</option>)}
            </select></label>
            <label>Topic title<input name={topic.key + '-title'} aria-label={`Edit title for ${topic.title}`} maxLength={80} defaultValue={topic.title} /></label>
            <label>Summary<textarea name={topic.key + '-summary'} maxLength={2000} defaultValue={topic.summary} /></label>
            <label>Learning objectives<textarea name={topic.key + '-objectives'} maxLength={2000} defaultValue={topic.objectives.join('\n')} /></label>
            {topic.difficulty !== null && <small>Suggested difficulty · {topic.difficulty} of 5</small>}
          </div>
        </details>
      </article>;
    })}
    <details className="personal-edit">
      <summary>Suggested relationships ({relations.length})</summary>
      <div className="stack">
        {!relations.length && <p>No relationships between the selected topics.</p>}
        {relations.map(relation => <div className="reading stack" key={relation.index}>
          <label className="row review-check"><input type="checkbox" name={'edge-' + relation.index} defaultChecked />
            <span>{names.get(relation.source)} → {names.get(relation.target)}</span></label>
          {relation.reason && <small>{relation.reason}</small>}
          <div className="review-edge">
            <label>From<select name={'from-' + relation.index} defaultValue={relation.source}>{selected.map(key => <option key={key} value={key}>{names.get(key)}</option>)}</select></label>
            <label>To<select name={'to-' + relation.index} defaultValue={relation.target}>{selected.map(key => <option key={key} value={key}>{names.get(key)}</option>)}</select></label>
            <label>Relationship<select name={'kind-' + relation.index} defaultValue={relation.kind}><option value="prerequisite">Prerequisite</option><option value="related">Related</option><option value="parent">Parent → subtopic</option></select></label>
          </div>
        </div>)}
      </div>
    </details>
    {error && <State kind="error">{error}</State>}
    <button className="button primary" disabled={busy || !selected.length}>{busy ? 'Saving topics…' : `Confirm ${selected.length} ${selected.length === 1 ? 'topic' : 'topics'}`}</button>
  </form>;
}
