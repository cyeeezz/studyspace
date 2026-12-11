'use client';

import { useRouter } from 'next/navigation';
import { Layers } from 'lucide-react';
import { useState } from 'react';
import { combinedHref, combinedLimit } from '@/lib/study/combined';

// Free study's "Combine topics": tick two or more topics of the subject to study their notes, flashcards and a quiz
// together. Shared by the demo (onStart) and the personal page (href, the Free study address to add ?topics= to).
export function CombineTopics({ topics, selected = [], onStart, href }: {
  topics: { id: string; title: string }[]; selected?: string[];
  onStart?: (ids: string[]) => void; href?: string;
}) {
  const router = useRouter();
  const [chosen, setChosen] = useState<string[]>(selected);
  if (topics.length < 2) return null;
  const toggle = (id: string) => setChosen(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id]);
  // Keep the subject's topic order, whatever order they were ticked in.
  const ordered = topics.filter(item => chosen.includes(item.id)).map(item => item.id);
  const start = () => { if (onStart) onStart(ordered); else if (href) router.push(combinedHref(href, ordered)); };
  return <details className="personal-edit combine-topics" open={selected.length > 1 || undefined}>
    <summary><Layers size={16} aria-hidden="true" /> Combine topics</summary>
    <div className="stack">
      <p className="quiet">Study several topics together: their notes in one place, one mixed flashcard deck and a quiz across them.</p>
      <fieldset className="stack review-selection"><legend>Choose 2 to {Math.min(combinedLimit, topics.length)} topics</legend>
        {topics.map(item => <label key={item.id} className="row review-check">
          <input type="checkbox" checked={chosen.includes(item.id)} disabled={!chosen.includes(item.id) && chosen.length >= combinedLimit} onChange={() => toggle(item.id)} />
          <span>{item.title}</span>
        </label>)}
      </fieldset>
      <div className="row wrap">
        <button type="button" className="button primary" disabled={ordered.length < 2} onClick={start}>Start combined session{ordered.length >= 2 ? ` · ${ordered.length} topics` : ''}</button>
        {chosen.length > 0 && <button type="button" className="button" onClick={() => setChosen([])}>Clear</button>}
      </div>
    </div>
  </details>;
}
