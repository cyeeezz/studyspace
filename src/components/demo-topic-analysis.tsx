'use client';

import { useState } from 'react';
import { TopicReview } from '@/components/topic-review';
import { State } from '@/components/ui';
import { useDemo } from '@/components/provider';
import { relationshipError, seedGraph, type SubjectGraph } from '@/lib/graph';
import type { Subject } from '@/lib/demo';
import type { Confirmation, GeneratedAnalysis } from '@/lib/analysis/model';

const sample = [{
  id: 'sample-water', title: 'Water cycle example', location: 'Page 1',
  text: 'Water evaporates from a liquid surface. As humid air cools, water vapour can condense into droplets. Clouds can release these droplets as precipitation.',
}];
const draft: GeneratedAnalysis = {
  topics: [
    { key: 'evaporation', title: 'Evaporation and cooling', summary: 'Water changes from liquid to vapour at its surface.', concepts: ['Evaporation'], objectives: ['Explain evaporation at a liquid surface.'], difficulty: 2, sources: ['sample-water'], existing: null },
    { key: 'condensation', title: 'Condensation and rainfall', summary: 'Cooling moist air allows water vapour to condense into droplets.', concepts: ['Condensation', 'Precipitation'], objectives: ['Connect cooling to condensation.'], difficulty: 2, sources: ['sample-water'], existing: null },
  ],
  edges: [{ source: 'evaporation', target: 'condensation', kind: 'related', reason: 'Both describe changes of state in the water cycle.' }],
};
const demoRun = '8d9aace7-5460-491f-9a31-5ef30b9d7f02';

export function DemoTopicAnalysis({ subject }: { subject: Subject }) {
  const { state, update } = useDemo();
  const [review, setReview] = useState(false);
  const [message, setMessage] = useState('');
  const [failure, setFailure] = useState(false);
  const graph = state.graphs[subject.id] ?? seedGraph(subject);

  function confirm(value: Confirmation) {
    const next: SubjectGraph = { topics: [...graph.topics], edges: [...graph.edges] };
    const mapped = new Map<string, string>();
    const created = new Set<string>();
    const reject = (message: string) => { setFailure(true); setMessage(message); };
    for (const item of value.topics) {
      const suggestion = draft.topics.find(topic => topic.key === item.key);
      const target = item.mergeInto ? mapped.get(item.mergeInto) : item.target;
      if (!suggestion || (item.mergeInto && !target)) return reject('Choose a valid merge target.');
      const refs = sample.map(({ id, title, location }) => ({ id, title, location }));
      if (target) {
        const topic = next.topics.find(topic => topic.id === target);
        if (!topic) return reject('The existing topic is unavailable.');
        next.topics = next.topics.map(item => item.id === target ? { ...item, sources: [...(item.sources ?? []).filter(ref => ref.id !== refs[0].id), ...refs] } : item);
        mapped.set(item.key, target);
        continue;
      }
      const title = item.title.trim();
      if (!title || next.topics.some(topic => topic.title.toLowerCase() === title.toLowerCase())) return reject('Use a unique topic name or attach its sources to the existing topic.');
      const id = crypto.randomUUID();
      const index = next.topics.length;
      next.topics.push({
        id, title, summary: item.summary, subtopics: [], sources: refs, mastery: null, priority: 'Unrated', minutes: null,
        position: { x: index % 2 * 252, y: Math.floor(index / 2) * 117 },
      });
      created.add(id);
      mapped.set(item.key, id);
    }
    const parented = new Set<string>();
    const parents: { source: string; target: string }[] = [];
    for (const item of value.edges) {
      const source = mapped.get(item.source);
      const target = mapped.get(item.target);
      if (!source || !target || source === target) return reject('Choose two different topics.');
      if (item.kind === 'parent') {
        if (!created.has(target) || parented.has(target)) return reject('Choose one parent for a new topic.');
        const cycle = relationshipError({ ...next, edges: parents.map((item, index) => ({ ...item, kind: 'prerequisite', id: `parent-${index}` })) }, { source, target, kind: 'prerequisite' });
        if (cycle) return reject('This parent relationship creates a cycle.');
        parented.add(target);
        parents.push({ source, target });
        next.topics = next.topics.map(topic => topic.id === source ? { ...topic, subtopics: [...topic.subtopics, next.topics.find(item => item.id === target)!.title] } : topic);
      } else {
        const reason = relationshipError(next, { source, target, kind: item.kind });
        if (reason) return reject(reason);
        next.edges.push({ id: crypto.randomUUID(), source, target, kind: item.kind });
      }
    }
    update(data => ({ ...data, graphs: { ...data.graphs, [subject.id]: next } }));
    setReview(false);
    setFailure(false);
    setMessage('Sample topics confirmed. Open Knowledge Map to see your changes.');
  }

  return <div className="stack">
    <div className="row spread wrap"><div><h3>Practise topic review</h3><p className="quiet">Seeded suggestions from a sample water-cycle passage. Changes stay in this demo.</p></div>
      <button className="button" onClick={() => { setReview(!review); setMessage(''); }}>{review ? 'Close sample review' : 'Review sample topics'}</button></div>
    {message && <State kind={failure ? 'error' : 'success'}>{message}</State>}
    {review && <TopicReview run={demoRun} draft={{ ...draft, topics: draft.topics.map(topic => ({
      ...topic, existing: graph.topics.find(item => item.title === topic.title)?.id ?? null,
    })) }} sources={sample} existing={graph.topics} count={1} onConfirm={confirm} />}
  </div>;
}
