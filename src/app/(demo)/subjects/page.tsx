'use client';
import Link from 'next/link';
import { ArrowRight, FileText, Pencil, Plus, Upload } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useDemo } from '@/components/provider';
import { Dialog, Progress, Segmented, State, SubjectIcon } from '@/components/ui';
import { KnowledgeMap } from '@/components/knowledge-map';
import { colours, format, fromKey, subjectExams, type Colour, type Subject } from '@/lib/demo';
import { learningResource } from '@/lib/resources';
import { seedGraph } from '@/lib/graph';

export default function Subjects() {
  const { state, update } = useDemo();
  const [selected, setSelected] = useState(state.subjects[0]?.id);
  const subject = state.subjects.find(subject => subject.id === selected) ?? state.subjects[0];
  const [tab, setTab] = useState('Topics');
  const [editor, setEditor] = useState<'add' | 'edit'>();
  const topics = subject ? (state.graphs[subject.id] ?? seedGraph(subject)).topics : [];
  const [notice, setNotice] = useState('');
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get('name')).trim();
    if (!name) return;
    const original = editor === 'edit' ? subject : undefined;
    const next: Subject = { ...(original ?? { id: crypto.randomUUID(), mastery: null, topics: [] }), name, colour: form.get('colour') as Colour, exam: String(form.get('exam')) };
    update(data => ({ ...data, subjects: original ? data.subjects.map(subject => subject.id === next.id ? next : subject) : [...data.subjects, next] }));
    setSelected(next.id); setEditor(undefined); setNotice('');
  }
  return <>
    <div className="page-head row spread"><div><h1>Subjects</h1><p>Organise your topics, materials and exams.</p></div><button className="button primary" onClick={() => setEditor('add')}><Plus size={18} /> Add subject</button></div>
    <div className="subject-grid">{state.subjects.map(item => <button key={item.id} className={`card subject-select tone-${item.colour}`} aria-pressed={item.id === subject?.id} onClick={() => { setSelected(item.id); setNotice(''); }}><SubjectIcon subject={item} /><strong>{item.name}</strong><small>{item.mastery === null ? 'Not assessed' : `${item.mastery}% estimated mastery`}</small></button>)}</div>
    {subject && <section className="card stack page-gap detail-card"><div className="row spread"><div><h2>{subject.name}</h2><p>{subjectExams(subject).length ? subjectExams(subject).map(exam => `${exam.title} · ${format(fromKey(exam.date), { dateStyle: 'medium' })}`).join(' · ') : 'No exam scheduled'}</p></div><button className="button" onClick={() => setEditor('edit')}><Pencil size={16} /> Edit</button></div>
    {subject.mastery !== null && <Progress value={subject.mastery} label="Estimated mastery" />}
    <Segmented options={['Topics', 'Knowledge Map', 'Materials', 'Study']} value={tab} onChange={setTab} label="Subject view" />
    {tab === 'Topics' && (topics.length ? <div className="topic-grid">{topics.map(topic => <article className={`reading tone-${subject.colour}`} key={topic.id}><h3>{topic.title}</h3><p>{topic.summary}</p>{learningResource(subject.id, topic.id) && <Link className="text-link" href={`/study?subject=${subject.id}&topic=${topic.id}&activity=notes`}>Open notes <ArrowRight size={15} /></Link>}</article>)}</div> : <State>No topics in this demo subject yet.</State>)}
    {tab === 'Knowledge Map' && <KnowledgeMap key={subject.id} subject={subject} />}
    {tab === 'Materials' && <><p>Preview only. Selected files stay on your device and are neither read nor analysed.</p><ul className="list-clean files">{state.materials.filter(file => file.subject === subject.id).map(file => <li key={file.id}><FileText size={18} /><span>{file.name}</span><small>{file.sample ? 'Sample' : 'Demo selection'}</small></li>)}</ul>{!state.materials.some(file => file.subject === subject.id) && <State>No materials selected.</State>}
    <label className="upload"><Upload size={18} /> Select a PDF or text file<input type="file" aria-label="Select a PDF or text file" accept=".pdf,.txt" onChange={event => { const file = event.target.files?.[0]; if (!file) return; if (!/\.(pdf|txt)$/i.test(file.name)) { setNotice('Choose a PDF or text file.'); return; } update(data => ({ ...data, materials: [...data.materials, { id: crypto.randomUUID(), subject: subject.id, name: file.name }] })); setNotice('Demo selection saved.'); event.target.value = ''; }} /></label>{notice && <State kind={notice.startsWith('Choose') ? 'error' : 'success'}>{notice}</State>}</>}
    {tab === 'Study' && <><p>Open free study with this subject selected.</p><Link className="button primary" href={`/study?subject=${subject.id}`}>Open subject study <ArrowRight size={17} /></Link>{topics.some(topic => learningResource(subject.id, topic.id)) && <Link className="text-link" href={`/study?diagnostic=1&subject=${subject.id}`}>Try a sample diagnostic</Link>}</>}
    </section>}
    {editor && <Dialog title={editor === 'add' ? 'Add subject' : 'Edit subject'} onClose={() => setEditor(undefined)}><form className="stack page-gap" onSubmit={save}><label>Subject name<input name="name" required maxLength={60} defaultValue={editor === 'edit' ? subject?.name : ''} /></label><label>Colour<select name="colour" defaultValue={editor === 'edit' ? subject?.colour : 'blue'}>{colours.map(colour => <option key={colour}>{colour}</option>)}</select></label><label>Exam date (optional)<input type="date" name="exam" defaultValue={editor === 'edit' ? subject?.exam : ''} /></label><button className="button primary">Save subject</button></form></Dialog>}
  </>;
}
