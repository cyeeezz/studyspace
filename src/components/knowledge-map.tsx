'use client';

import Link from 'next/link';
import { ArrowLeftRight, ArrowRight, Maximize, Minimize, Minus, Pencil, Plus, RotateCcw, Search, Trash2 } from 'lucide-react';
import { Background, Handle, MarkerType, Position, ReactFlow, ReactFlowProvider, useReactFlow, type Connection, type Edge, type Node, type NodeProps } from '@xyflow/react';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { describeRelationship, relationshipChanges, relationshipError, seedGraph, type RelationKind, type Relationship, type RelationshipChanges, type SubjectGraph, type Topic } from '@/lib/graph';
import { learningResource } from '@/lib/resources';
import type { Subject } from '@/lib/demo';
import { useDemo } from './provider';
import { Dialog, Segmented, State } from './ui';
import { masteryStates, masterySlug, MasteryLegend, TopicMasteryPanel } from './mastery-view';
import { stateFor, type Confidence, type MasteryState } from '@/lib/mastery/engine';
import '@xyflow/react/dist/style.css';

type NodeData = { label: string; state: MasteryState; mastery: number | null; confidence: Confidence | null; sample: boolean };
type GraphNode = Node<NodeData, 'topic'>;
type Editor = 'add' | 'rename' | 'remove';
type Draft = Omit<Relationship, 'id'>;
const homeViewport = { x: 30, y: 28, zoom: 0.9 };
const fitOptions = { padding: 0.2, maxZoom: 1.12 };
const mapModes = ['View', 'Edit'] as const;

export type PersonalMap = {
  graph: SubjectGraph;
  move: (id: string, position: GraphNode['position']) => Promise<{ error?: string }>;
  saveRelationships: (changes: RelationshipChanges) => Promise<{ error?: string }>;
};

// Personal topics show only computed mastery; demo topics show their sample value, labelled as such.
export function nodeMastery(topic: Topic, personal: boolean): Omit<NodeData, 'label'> {
  if (personal) return { state: topic.masteryView?.state ?? 'Unassessed', mastery: topic.masteryView?.mastery ?? null, confidence: topic.masteryView?.confidence ?? null, sample: false };
  return { state: topic.mastery === null ? 'Unassessed' : stateFor(topic.mastery), mastery: topic.mastery, confidence: null, sample: true };
}

export function nodeMeta({ state, mastery, confidence, sample }: Omit<NodeData, 'label'>) {
  if (state === 'Unassessed' || mastery === null) return 'Not assessed';
  return `${mastery}%${sample ? ' · sample' : ''}${confidence ? ` · ${confidence.toLowerCase()}` : ''}`;
}

function TopicNode({ data }: NodeProps<GraphNode>) {
  return <>
    <Handle type="target" position={Position.Top} />
    <span className="topic-node-title">{data.label}</span>
    <span className="topic-node-meta"><span className="mastery-dot" aria-hidden="true" />{nodeMeta(data)}</span>
    <Handle type="source" position={Position.Bottom} />
  </>;
}
const nodeTypes = { topic: TopicNode };

export function KnowledgeMap({ subject, personal }: { subject: Subject; personal?: PersonalMap }) {
  return <ReactFlowProvider><GraphView subject={subject} personal={personal} /></ReactFlowProvider>;
}

function GraphView({ subject, personal }: { subject: Subject; personal?: PersonalMap }) {
  const { state, update } = useDemo();
  const seed = useMemo(() => personal?.graph ?? seedGraph(subject), [subject, personal]);
  const graph = personal?.graph ?? state.graphs[subject.id] ?? seed;
  const [selected, setSelected] = useState('');
  const [search, setSearch] = useState('');
  const [mastery, setMastery] = useState('all');
  const [relationship, setRelationship] = useState('all');
  const [view, setView] = useState('Canvas');
  const [editor, setEditor] = useState<Editor>();
  const [error, setError] = useState('');
  const [positionError, setPositionError] = useState('');
  const [collapsed, setCollapsed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  // Relationship editing works on a draft that is saved or discarded as a whole.
  const [mode, setMode] = useState<typeof mapModes[number]>('View');
  const [draft, setDraft] = useState<Relationship[] | null>(null);
  const [selectedEdge, setSelectedEdge] = useState('');
  const [editError, setEditError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const editing = mode === 'Edit';
  const workingEdges = useMemo(() => draft ?? graph.edges, [draft, graph.edges]);
  const changes = useMemo(() => relationshipChanges(graph.edges, workingEdges), [graph.edges, workingEdges]);
  const unsaved = changes.remove.length + changes.add.length;
  const expansionControl = useRef<HTMLButtonElement>(null);
  const { fitView, setViewport, zoomIn, zoomOut } = useReactFlow<GraphNode>();
  const topic = graph.topics.find(item => item.id === selected);
  const levels = useMemo(() => new Map(graph.topics.map(item => [item.id, nodeMastery(item, !!personal)])), [graph.topics, personal]);
  const visible = useMemo(() => graph.topics.filter(item => item.title.toLowerCase().includes(search.trim().toLowerCase()) &&
    (mastery === 'all' || masterySlug(levels.get(item.id)!.state) === mastery)), [graph.topics, search, mastery, levels]);
  const visibleIds = useMemo(() => new Set(visible.map(item => item.id)), [visible]);
  const displayedEdges = useMemo(() => workingEdges.filter(edge => visibleIds.has(edge.source) && visibleIds.has(edge.target) && (relationship === 'all' || edge.kind === relationship)), [workingEdges, visibleIds, relationship]);
  const filterSelection = visibleIds.has(selected) ? selected : '';
  const connected = useMemo(() => new Set(displayedEdges.filter(edge => edge.source === filterSelection || edge.target === filterSelection).flatMap(edge => [edge.source, edge.target])), [displayedEdges, filterSelection]);
  const visualNodes = useMemo<GraphNode[]>(() => visible.map(item => {
    const level = levels.get(item.id)!;
    return {
      id: item.id, type: 'topic', width: 176, position: item.position,
      data: { label: item.title, ...level }, selected: item.id === filterSelection,
      ariaLabel: `${item.title}, ${level.state === 'Unassessed' ? 'not assessed' : `${level.state}, ${nodeMeta(level)}`}`,
      className: [filterSelection && item.id !== filterSelection ? connected.has(item.id) ? 'node-connected' : 'node-dim' : '', `mastery-${masterySlug(level.state)}`].filter(Boolean).join(' '),
    };
  }), [visible, filterSelection, connected, levels]);
  const [initialNodes] = useState(visualNodes);
  const projectedNodes = useRef(initialNodes);
  const { setNodes } = useReactFlow<GraphNode>();
  useEffect(() => {
    if (projectedNodes.current === visualNodes) return;
    const last = new Map(projectedNodes.current.map(node => [node.id, node]));
    projectedNodes.current = visualNodes;
    setNodes(current => {
      const live = new Map(current.map(node => [node.id, node]));
      return visualNodes.map(node => {
        const previous = last.get(node.id);
        const existing = live.get(node.id);
        if (!existing || !previous) return node;
        if (previous.position === node.position && nodeMeta(previous.data) === nodeMeta(node.data) && previous.data.label === node.data.label &&
            previous.data.state === node.data.state && previous.selected === node.selected && previous.className === node.className) return existing;
        return { ...existing, ...node, position: previous.position === node.position ? existing.position : node.position };
      });
    });
  }, [setNodes, visualNodes]);

  const edges = useMemo<Edge[]>(() => displayedEdges.map(edge => {
    const related = edge.kind === 'related';
    const chosen = editing && edge.id === selectedEdge;
    const highlighted = chosen || (!editing && filterSelection && (edge.source === filterSelection || edge.target === filterSelection));
    const stroke = highlighted ? 'var(--accent-ink)' : related ? 'var(--lavender-ink)' : 'var(--blue-ink)';
    return { id: edge.id, source: edge.source, target: edge.target, type: 'default', interactionWidth: 22, ariaLabel: describeRelationship(edge, id => graph.topics.find(item => item.id === id)?.title ?? ''),
      markerEnd: related ? undefined : { type: MarkerType.ArrowClosed, color: stroke },
      style: { stroke, strokeWidth: chosen ? 3.2 : highlighted ? 2.4 : 1.6, strokeDasharray: related ? '5 5' : undefined, opacity: !editing && filterSelection && !highlighted ? 0.25 : 1 } };
  }), [displayedEdges, filterSelection, editing, selectedEdge, graph.topics]);
  const select = useCallback((id: string) => { setSelected(id); setCollapsed(false); }, []);
  const selectNode = useCallback((_: unknown, node: GraphNode) => select(node.id), [select]);
  const clearSelection = useCallback(() => { select(''); setSelectedEdge(''); }, [select]);
  const toggleExpanded = useCallback(() => setExpanded(previous => !previous), []);
  useEffect(() => {
    if (!expanded) return;
    const close = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || document.querySelector('dialog[open]')) return;
      setExpanded(false);
      expansionControl.current?.focus();
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [expanded]);
  function edit(next: Editor) { setError(''); setEditor(next); }
  const saveGraph = useCallback((change: (current: SubjectGraph) => SubjectGraph) => {
    update(data => ({ ...data, graphs: { ...data.graphs, [subject.id]: change(data.graphs[subject.id] ?? seed) } }));
  }, [update, subject.id, seed]);
  const commitPosition = useCallback((_: unknown, node: GraphNode) => {
    if (personal) {
      setPositionError('');
      void personal.move(node.id, node.position).then(result => setPositionError(result.error ?? '')).catch(() => setPositionError('This position could not be saved.'));
      return;
    }
    saveGraph(current => ({ ...current, topics: current.topics.map(item => item.id === node.id ? { ...item, position: node.position } : item) }));
  }, [saveGraph, personal]);

  function changeMode(next: string) {
    if (next === mode) return;
    if (next === 'View' && unsaved) { setEditError('Save or discard your relationship changes first.'); return; }
    setMode(next === 'Edit' ? 'Edit' : 'View');
    setDraft(next === 'Edit' ? graph.edges : null);
    setSelectedEdge(''); setEditError(''); setNotice('');
  }
  // Each staged change is checked against the rest of the draft. Restoring an original relationship reuses its id.
  function stage(edge: Draft, replacing?: string) {
    const others = workingEdges.filter(item => item.id !== replacing);
    const failure = relationshipError({ topics: graph.topics, edges: others }, edge);
    if (failure) { setEditError(failure); return false; }
    const original = graph.edges.find(item => item.source === edge.source && item.target === edge.target && item.kind === edge.kind && !others.some(other => other.id === item.id));
    const next = { ...edge, id: original?.id ?? crypto.randomUUID() };
    setDraft([...others, next]);
    setSelectedEdge(next.id); setEditError(''); setNotice('');
    return true;
  }
  function removeEdge(id: string) {
    setDraft(workingEdges.filter(item => item.id !== id));
    setSelectedEdge(''); setEditError(''); setNotice('');
  }
  const connect = useCallback((connection: Connection) => {
    if (connection.source && connection.target) stage({ source: connection.source, target: connection.target, kind: 'prerequisite' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workingEdges, graph]);
  const pickEdge = useCallback((_: unknown, edge: Edge) => { if (editing) { setSelectedEdge(edge.id); setEditError(''); } }, [editing]);
  async function saveRelationships() {
    if (!unsaved) return;
    if (!personal) {
      const next = workingEdges;
      saveGraph(current => ({ ...current, edges: next }));
    } else {
      setSaving(true);
      const result = await personal.saveRelationships(changes).catch(() => ({ error: 'We couldn’t save your changes. Check your connection and try again.' }));
      setSaving(false);
      if (result.error) { setEditError(result.error); return; }
    }
    setMode('View'); setDraft(null); setSelectedEdge(''); setEditError('');
    setNotice(`Relationship ${unsaved === 1 ? 'change' : 'changes'} saved.`);
  }
  function discard() { setDraft(graph.edges); setSelectedEdge(''); setEditError(''); setNotice(''); }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (editor === 'remove' && topic) {
      saveGraph(current => ({ topics: current.topics.filter(item => item.id !== topic.id), edges: current.edges.filter(edge => edge.source !== topic.id && edge.target !== topic.id) }));
      select('');
    } else {
      const title = String(form.get('title')).trim();
      if (!title) { setError('Enter a topic name.'); return; }
      if (graph.topics.some(item => (editor !== 'rename' || item.id !== topic?.id) && item.title.toLowerCase() === title.toLowerCase())) { setError('A topic already uses this name.'); return; }
      if (editor === 'rename' && topic) {
        update(data => {
          const current = data.graphs[subject.id] ?? seedGraph(subject);
          return { ...data, graphs: { ...data.graphs, [subject.id]: { ...current, topics: current.topics.map(item => item.id === topic.id ? { ...item, title } : item) } },
            tasks: data.tasks.map(task => task.subject === subject.id && (task.topicId ? task.topicId === topic.id : task.title === topic.title)
              ? { ...task, title, topicId: topic.id, lessonKey: task.lessonKey ?? topic.title } : task) };
        });
      } else {
        const id = crypto.randomUUID();
        saveGraph(current => ({
          ...current, topics: [...current.topics, {
            id, title, summary: 'No sample study material has been added.', subtopics: [], mastery: null, priority: 'Unrated', minutes: null,
            position: { x: 0, y: Math.max(-117, ...current.topics.map(item => item.position.y)) + 117 },
          }],
        }));
        setSearch(''); setMastery('all'); select(id);
      }
    }
    setEditor(undefined);
  }

  const incident = workingEdges.filter(edge => edge.source === selected || edge.target === selected);
  const titleOf = (id: string) => graph.topics.find(item => item.id === id)?.title ?? '';
  const neighbours = (source: boolean) => incident.filter(edge => edge.kind === 'prerequisite' && (source ? edge.source : edge.target) === selected).map(edge => titleOf(source ? edge.target : edge.source)).join(', ') || 'None';
  const editorTitle = editor === 'add' ? 'Add topic' : editor === 'rename' ? 'Rename topic' : 'Remove topic?';
  const studyBase = personal ? '/account/study' : '/study';
  return <div className={`stack graph-workspace tone-${subject.colour} ${expanded ? 'graph-expanded' : ''}`}>
    <div className="graph-toolbar">
      <label className="graph-search"><span><Search size={15} /> Topic search</span><input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Find a topic" /></label>
      <label>Mastery<select aria-label="Mastery" value={mastery} onChange={event => setMastery(event.target.value)}><option value="all">All levels</option>{masteryStates.map(item => <option key={item} value={masterySlug(item)}>{item === 'Unassessed' ? 'Not assessed' : item}</option>)}</select></label>
      <label>Relationships<select aria-label="Relationships" value={relationship} onChange={event => setRelationship(event.target.value)}><option value="all">All types</option><option value="prerequisite">Prerequisites</option><option value="related">Related topics</option></select></label>
    </div>
    <div className="row spread wrap">
      <div className="row wrap"><Segmented label="Map view" value={view} options={['Canvas', 'List']} onChange={setView} /><Segmented label="Map mode" value={mode} options={mapModes} onChange={changeMode} /></div>
      <div className="row wrap"><button ref={expansionControl} className="button small" aria-expanded={expanded} onClick={toggleExpanded}>{expanded ? <Minimize size={16} /> : <Maximize size={16} />}{expanded ? 'Exit expanded map' : 'Expand map'}</button><button className="button small" disabled={!selected && !selectedEdge} onClick={clearSelection}>Reset selection</button>{!personal && <button className="button small primary" onClick={() => edit('add')}><Plus size={16} /> Add topic</button>}</div>
    </div>
    {positionError && <State kind="error">{positionError}</State>}
    {notice && <State kind="success">{notice}</State>}
    <div className="graph-layout"><div className="stack">
      <div className={`map ${editing ? 'map-editing' : ''}`} hidden={view !== 'Canvas'} aria-label="Topic relationship canvas" onKeyDownCapture={event => {
        const node = (event.target as HTMLElement).closest<HTMLElement>('.react-flow__node');
        if (!node?.dataset.id || !['Enter', ' ', 'Escape'].includes(event.key)) return;
        event.preventDefault(); event.stopPropagation();
        select(event.key === 'Escape' ? '' : node.dataset.id);
      }}>
        <ReactFlow<GraphNode> defaultNodes={initialNodes} edges={edges} nodeTypes={nodeTypes} defaultViewport={homeViewport} fitView fitViewOptions={fitOptions} minZoom={0.25} maxZoom={2}
          onNodeClick={selectNode} onPaneClick={clearSelection} onEdgeClick={pickEdge} onConnect={connect} nodesConnectable={editing} elementsSelectable={false}
          onNodeDragStop={commitPosition} nodeDragThreshold={3} panOnDrag zoomOnScroll zoomOnPinch preventScrolling deleteKeyCode={null} aria-label="Knowledge graph">
          <Background color="var(--graph-dot)" gap={19} size={1.1} />
        </ReactFlow>
        <div className="map-controls glass row compact">
          <button className="icon-button" aria-label="Zoom in" onClick={() => void zoomIn()}><Plus size={17} /></button>
          <button className="icon-button" aria-label="Zoom out" onClick={() => void zoomOut()}><Minus size={17} /></button>
          <button className="icon-button" aria-label="Fit graph to viewport" onClick={() => void fitView(fitOptions)}><Maximize size={16} /></button>
          <button className="icon-button" aria-label="Reset graph view" onClick={() => void setViewport(homeViewport)}><RotateCcw size={16} /></button>
        </div>
        {!visible.length && <div className="graph-empty"><State>{graph.topics.length ? 'No topics match these filters.' : 'Add a topic to begin.'}</State></div>}
      </div>{view === 'List' && <div className="map-list stack">{visible.length ? visible.map(item => {
        const connections = displayedEdges.filter(edge => edge.source === item.id || edge.target === item.id);
        return <div key={item.id} className="reading"><button className="text-link" aria-pressed={selected === item.id} onClick={() => select(item.id)}>{item.title} <ArrowRight size={15} /></button>
          <small className={`mastery-text mastery-${masterySlug(levels.get(item.id)!.state)}`}><span className="mastery-dot" aria-hidden="true" />{nodeMeta(levels.get(item.id)!)}</small>
          <ul>{connections.map(edge => <li key={edge.id}>{edge.kind === 'related' ? 'Related to' : edge.target === item.id ? 'Requires' : 'Supports'} {titleOf(edge.target === item.id ? edge.source : edge.target)}</li>)}</ul></div>;
      }) : <State>No matching topics.</State>}</div>}
      <div className="graph-legend row wrap"><span><i /> Prerequisite → dependent</span><span><i /> Related topics</span><MasteryLegend /></div>
    </div>
    {editing ? <RelationshipEditor topics={graph.topics} edges={workingEdges} selected={selectedEdge} focusTopic={selected} saving={saving} unsaved={unsaved} error={editError}
      titleOf={titleOf} onSelect={id => { setSelectedEdge(id); setEditError(''); }} onStage={stage} onRemove={removeEdge} onSave={() => void saveRelationships()} onDiscard={discard} />
    : <aside className="graph-inspector stack"><div className="row spread"><h3>Topic inspector</h3>{topic && <button className="button small" aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)}>{collapsed ? 'Show details' : 'Hide details'}</button>}</div>
    {!topic ? <p>Select a topic to see its learning resources and relationships.</p> : !collapsed && <>
      <h2>{topic.title}</h2><p>{topic.summary}</p>
      {personal ? topic.masteryView ? <TopicMasteryPanel view={topic.masteryView} studyHref={activity => `${studyBase}?mode=free&subject=${subject.id}&topic=${topic.id}&activity=${activity}`} />
        : <p className="quiet"><span className="mastery-badge mastery-unassessed"><span className="mastery-dot" aria-hidden="true" />Not assessed</span></p>
        : <dl className="topic-metrics"><div><dt>Mastery</dt><dd><span className={`mastery-badge mastery-${masterySlug(levels.get(topic.id)!.state)}`}><span className="mastery-dot" aria-hidden="true" />{topic.mastery === null ? 'Not assessed' : `${topic.mastery}% · sample`}</span></dd></div><div><dt>Revision priority</dt><dd>{topic.priority}</dd></div><div><dt>Study time</dt><dd>{topic.minutes ? `${topic.minutes} min` : 'Unknown'}</dd></div></dl>}
      {!!topic.sources?.length && <div><h3>Sources</h3><ul>{topic.sources.map(source => <li key={source.id}>{source.href ? <Link className="text-link" href={source.href}>{source.title} · {source.location}</Link> : <span>{source.title} · {source.location}</span>}</li>)}</ul></div>}
      <div><h3>Subtopics</h3><p>{topic.subtopics.join(' · ') || 'None recorded'}</p></div>
      <div><h3>Prerequisites</h3><p>{neighbours(false)}</p></div><div><h3>Dependents</h3><p>{neighbours(true)}</p></div><div><h3>Related concepts</h3><p>{incident.filter(edge => edge.kind === 'related').map(edge => titleOf(edge.source === selected ? edge.target : edge.source)).join(', ') || 'None'}</p></div>
      {personal ? !topic.masteryView && <div className="row wrap" aria-label="Open study resources">{['Notes', 'Flashcards', 'Quiz'].map(activity => <Link key={activity} className="button small" href={`${studyBase}?mode=free&subject=${subject.id}&topic=${topic.id}&activity=${activity.toLowerCase()}`}>{activity}</Link>)}</div> : learningResource(subject.id, topic.id) ? <div className="row wrap" aria-label="Open study resources">{['Notes', 'Flashcards', 'Quiz'].map(activity => <Link key={activity} className="button small" href={`${studyBase}?subject=${subject.id}&topic=${topic.id}&activity=${activity.toLowerCase()}`}>{activity}</Link>)}</div> : <p className="quiet">No sample resources for this topic. Document processing and AI-generated resources are planned for a later milestone.</p>}
      {!personal && <div className="row wrap"><button className="button small" onClick={() => edit('rename')}>Rename topic</button><button className="button small danger" onClick={() => edit('remove')}>Remove topic</button></div>}
      <p className="quiet">Switch to Edit to change this topic’s relationships.</p>
    </>}
    </aside>}</div>
    {editor && <Dialog title={editorTitle} onClose={() => setEditor(undefined)}><form className="stack page-gap" onSubmit={submit}>
      {editor === 'remove' ? <p>Remove {topic?.title} and its relationships from this subject’s map? Existing scheduled sessions are kept.</p> : <label>Topic name<input name="title" maxLength={65} required defaultValue={editor === 'rename' ? topic?.title : ''} /></label>}
      {error && <State kind="error">{error}</State>}
      <button className="button primary">{editor === 'remove' ? 'Confirm removal' : 'Save topic'}</button>
    </form></Dialog>}
  </div>;
}

// The accessible alternative to drag-to-connect: choose topics from lists, then change, reverse or remove a
// relationship. Nothing is saved until Save changes; topics themselves are never removed here.
function RelationshipEditor({ topics, edges, selected, focusTopic, saving, unsaved, error, titleOf, onSelect, onStage, onRemove, onSave, onDiscard }: {
  topics: Topic[]; edges: Relationship[]; selected: string; focusTopic: string; saving: boolean; unsaved: number; error: string;
  titleOf: (id: string) => string; onSelect: (id: string) => void; onStage: (edge: Draft, replacing?: string) => boolean;
  onRemove: (id: string) => void; onSave: () => void; onDiscard: () => void;
}) {
  const [confirming, setConfirming] = useState('');
  const edge = edges.find(item => item.id === selected);
  const firstSource = focusTopic || topics[0]?.id || '';
  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    onStage({ source: String(form.get('source')), target: String(form.get('target')), kind: form.get('kind') === 'related' ? 'related' : 'prerequisite' });
  }
  const arrow = (item: Relationship) => item.kind === 'related' ? '↔' : '→';
  return <aside className="graph-inspector stack relationship-editor" aria-label="Relationship editor">
    <div className="row spread"><h3>Edit relationships</h3>{unsaved > 0 && <span className="quiet">{unsaved} unsaved {unsaved === 1 ? 'change' : 'changes'}</span>}</div>
    <p className="quiet">Drag from a topic’s lower handle to another topic, or choose topics below.</p>
    <form className="stack relation-form" onSubmit={add} key={firstSource}>
      <label>From topic<select name="source" defaultValue={firstSource}>{topics.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
      <label>Relationship type<select name="kind"><option value="prerequisite">Is a prerequisite for</option><option value="related">Is related to</option></select></label>
      <label>To topic<select name="target" defaultValue={topics.find(item => item.id !== firstSource)?.id}>{topics.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
      <button className="button small" disabled={topics.length < 2}><Plus size={15} /> Add relationship</button>
    </form>
    {error && <State kind="error">{error}</State>}
    {edge && <div className="relation-edit stack" aria-label="Selected relationship">
      <strong>{describeRelationship(edge, titleOf)}</strong>
      <label>Relationship type<select value={edge.kind} onChange={event => onStage({ ...edge, kind: event.target.value as RelationKind }, edge.id)}><option value="prerequisite">Prerequisite → dependent</option><option value="related">Related topics</option></select></label>
      {confirming === edge.id ? <div className="stack"><p>Remove this relationship? Both topics stay on the map.</p><div className="row wrap">
        <button className="button small danger" onClick={() => { onRemove(edge.id); setConfirming(''); }}>Remove relationship</button><button className="button small" onClick={() => setConfirming('')}>Keep</button></div></div>
      : <div className="row wrap">
        {edge.kind === 'prerequisite' && <button className="button small" onClick={() => onStage({ source: edge.target, target: edge.source, kind: edge.kind }, edge.id)}><ArrowLeftRight size={15} /> Reverse direction</button>}
        <button className="button small danger" onClick={() => setConfirming(edge.id)}><Trash2 size={15} /> Remove…</button></div>}
    </div>}
    <div className="stack"><h3>Relationships</h3>
      {edges.length ? <ul className="relation-list list-clean">{edges.map(item => <li key={item.id}>
        <button className="relation-row" aria-pressed={item.id === selected} aria-label={`Select relationship: ${describeRelationship(item, titleOf)}`} onClick={() => onSelect(item.id)}>
          <span>{titleOf(item.source)} <span aria-hidden="true">{arrow(item)}</span> {titleOf(item.target)}</span><Pencil size={14} aria-hidden="true" /></button></li>)}</ul>
        : <p className="quiet">No relationships yet.</p>}
    </div>
    <div className="row wrap relation-actions"><button className="button small" disabled={!unsaved || saving} onClick={onDiscard}>Discard changes</button>
      <button className="button small primary" disabled={!unsaved || saving} onClick={onSave}>{saving ? 'Saving…' : 'Save changes'}</button></div>
  </aside>;
}
