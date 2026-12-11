'use client';

import Link from 'next/link';
import { ArrowRight, GitBranch, Maximize, Minimize, Minus, Plus, RotateCcw, Search } from 'lucide-react';
import { Background, MarkerType, ReactFlow, ReactFlowProvider, useReactFlow, type Edge, type Node } from '@xyflow/react';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { relationshipError, seedGraph, type Relationship, type SubjectGraph } from '@/lib/graph';
import { learningResource } from '@/lib/resources';
import type { Subject } from '@/lib/demo';
import { useDemo } from './provider';
import { Dialog, Segmented, State } from './ui';
import '@xyflow/react/dist/style.css';

type GraphNode = Node<{ label: string }>;
type Editor = 'add' | 'rename' | 'remove' | 'connect';
const homeViewport = { x: 30, y: 28, zoom: 0.9 };
const fitOptions = { padding: 0.2, maxZoom: 1.12 };

type PersonalMap = { graph: SubjectGraph; move: (id: string, position: GraphNode['position']) => Promise<{ error?: string }> };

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
  const expansionControl = useRef<HTMLButtonElement>(null);
  const { fitView, setViewport, zoomIn, zoomOut } = useReactFlow<GraphNode>();
  const topic = graph.topics.find(item => item.id === selected);
  const visible = useMemo(() => graph.topics.filter(item => item.title.toLowerCase().includes(search.trim().toLowerCase()) &&
    (mastery === 'all' || (mastery === 'unknown' ? item.mastery === null : item.mastery !== null && (mastery === 'review' ? item.mastery < 70 : item.mastery >= 70)))), [graph.topics, search, mastery]);
  const visibleIds = useMemo(() => new Set(visible.map(item => item.id)), [visible]);
  const displayedEdges = useMemo(() => graph.edges.filter(edge => visibleIds.has(edge.source) && visibleIds.has(edge.target) && (relationship === 'all' || edge.kind === relationship)), [graph.edges, visibleIds, relationship]);
  const filterSelection = visibleIds.has(selected) ? selected : '';
  const connected = useMemo(() => new Set(displayedEdges.filter(edge => edge.source === filterSelection || edge.target === filterSelection).flatMap(edge => [edge.source, edge.target])), [displayedEdges, filterSelection]);
  const visualNodes = useMemo<GraphNode[]>(() => visible.map(item => ({
    id: item.id, width: 176, position: item.position,
    data: { label: item.title }, selected: item.id === filterSelection, ariaLabel: item.title,
    className: filterSelection && item.id !== filterSelection ? connected.has(item.id) ? 'node-connected' : 'node-dim' : '',
  })), [visible, filterSelection, connected]);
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
        if (previous.position === node.position && previous.data.label === node.data.label &&
            previous.selected === node.selected && previous.className === node.className) return existing;
        return { ...existing, ...node, position: previous.position === node.position ? existing.position : node.position };
      });
    });
  }, [setNodes, visualNodes]);

  const edges = useMemo<Edge[]>(() => displayedEdges.map(edge => {
    const related = edge.kind === 'related';
    const highlighted = filterSelection && (edge.source === filterSelection || edge.target === filterSelection);
    const stroke = highlighted ? 'var(--accent-ink)' : related ? 'var(--lavender-ink)' : 'var(--blue-ink)';
    return { ...edge, type: 'default', markerEnd: related ? undefined : { type: MarkerType.ArrowClosed, color: stroke },
      style: { stroke, strokeWidth: highlighted ? 2.4 : 1.6, strokeDasharray: related ? '5 5' : undefined, opacity: filterSelection && !highlighted ? 0.25 : 1 } };
  }), [displayedEdges, filterSelection]);
  const select = useCallback((id: string) => { setSelected(id); setCollapsed(false); }, []);
  const selectNode = useCallback((_: unknown, node: GraphNode) => select(node.id), [select]);
  const clearSelection = useCallback(() => select(''), [select]);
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
  function edit(mode: Editor) { setError(''); setEditor(mode); }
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
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (editor === 'connect') {
      const next: Relationship = { id: crypto.randomUUID(), source: String(form.get('source')), target: String(form.get('target')), kind: form.get('kind') === 'related' ? 'related' : 'prerequisite' };
      const failure = relationshipError(graph, next);
      if (failure) { setError(failure); return; }
      saveGraph(current => relationshipError(current, next) ? current : { ...current, edges: [...current.edges, next] });
      select(next.source);
    } else if (editor === 'remove' && topic) {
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

  const incident = graph.edges.filter(edge => edge.source === selected || edge.target === selected);
  const titleOf = (id: string) => graph.topics.find(item => item.id === id)?.title ?? '';
  const neighbours = (source: boolean) => incident.filter(edge => edge.kind === 'prerequisite' && (source ? edge.source : edge.target) === selected).map(edge => titleOf(source ? edge.target : edge.source)).join(', ') || 'None';
  const editorTitle = editor === 'add' ? 'Add topic' : editor === 'rename' ? 'Rename topic' : editor === 'remove' ? 'Remove topic?' : 'Connect topics';
  return <div className={`stack graph-workspace tone-${subject.colour} ${expanded ? 'graph-expanded' : ''}`}>
    <div className="graph-toolbar">
      <label className="graph-search"><span><Search size={15} /> Topic search</span><input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Find a topic" /></label>
      {!personal && <label>Mastery<select aria-label="Mastery" value={mastery} onChange={event => setMastery(event.target.value)}><option value="all">All levels</option><option value="review">Below 70%</option><option value="confident">70% and above</option><option value="unknown">Not assessed</option></select></label>}
      <label>Relationships<select aria-label="Relationships" value={relationship} onChange={event => setRelationship(event.target.value)}><option value="all">All types</option><option value="prerequisite">Prerequisites</option><option value="related">Related topics</option></select></label>
    </div>
    <div className="row spread wrap"><Segmented label="Map view" value={view} options={['Canvas', 'List']} onChange={setView} /><div className="row wrap"><button ref={expansionControl} className="button small" aria-expanded={expanded} onClick={toggleExpanded}>{expanded ? <Minimize size={16} /> : <Maximize size={16} />}{expanded ? 'Exit expanded map' : 'Expand map'}</button><button className="button small" disabled={!selected} onClick={() => select('')}>Reset selection</button>{!personal && <><button className="button small" disabled={graph.topics.length < 2} onClick={() => edit('connect')}><GitBranch size={16} /> Connect topics</button><button className="button small primary" onClick={() => edit('add')}><Plus size={16} /> Add topic</button></>}</div></div>
    {positionError && <State kind="error">{positionError}</State>}
    <div className="graph-layout"><div className="stack">
      <div className="map" hidden={view !== 'Canvas'} aria-label="Topic relationship canvas" onKeyDownCapture={event => {
        const node = (event.target as HTMLElement).closest<HTMLElement>('.react-flow__node');
        if (!node?.dataset.id || !['Enter', ' ', 'Escape'].includes(event.key)) return;
        event.preventDefault(); event.stopPropagation();
        select(event.key === 'Escape' ? '' : node.dataset.id);
      }}>
        <ReactFlow<GraphNode> defaultNodes={initialNodes} edges={edges} defaultViewport={homeViewport} fitView fitViewOptions={fitOptions} minZoom={0.25} maxZoom={2}
          onNodeClick={selectNode} onPaneClick={clearSelection} nodesConnectable={false} elementsSelectable={false}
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
          <ul>{connections.map(edge => <li key={edge.id}>{edge.kind === 'related' ? 'Related to' : edge.target === item.id ? 'Requires' : 'Supports'} {titleOf(edge.target === item.id ? edge.source : edge.target)}</li>)}</ul></div>;
      }) : <State>No matching topics.</State>}</div>}
      <div className="graph-legend row wrap"><span><i /> Prerequisite → dependent</span><span><i /> Related topics</span></div>
    </div>
    <aside className="graph-inspector stack"><div className="row spread"><h3>Topic inspector</h3>{topic && <button className="button small" aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)}>{collapsed ? 'Show details' : 'Hide details'}</button>}</div>
    {!topic ? <p>Select a topic to see its learning resources and relationships.</p> : !collapsed && <>
      <h2>{topic.title}</h2><p>{topic.summary}</p>
      <dl className="topic-metrics"><div><dt>Mastery</dt><dd>{topic.mastery === null ? 'Not assessed' : `${topic.mastery}%`}</dd></div><div><dt>Revision priority</dt><dd>{topic.priority}</dd></div><div><dt>Study time</dt><dd>{topic.minutes ? `${topic.minutes} min` : 'Unknown'}</dd></div></dl>
      {!!topic.sources?.length && <div><h3>Sources</h3><ul>{topic.sources.map(source => <li key={source.id}>{source.href ? <Link className="text-link" href={source.href}>{source.title} · {source.location}</Link> : <span>{source.title} · {source.location}</span>}</li>)}</ul></div>}
      <div><h3>Subtopics</h3><p>{topic.subtopics.join(' · ') || 'None recorded'}</p></div>
      <div><h3>Prerequisites</h3><p>{neighbours(false)}</p></div><div><h3>Dependents</h3><p>{neighbours(true)}</p></div><div><h3>Related concepts</h3><p>{incident.filter(edge => edge.kind === 'related').map(edge => titleOf(edge.source === selected ? edge.target : edge.source)).join(', ') || 'None'}</p></div>
      {personal ? <div className="row wrap" aria-label="Open study resources">{['Notes', 'Flashcards', 'Quiz'].map(activity => <Link key={activity} className="button small" href={`/account/study?subject=${subject.id}&topic=${topic.id}&activity=${activity.toLowerCase()}`}>{activity}</Link>)}</div> : learningResource(subject.id, topic.id) ? <div className="row wrap" aria-label="Open study resources">{['Notes', 'Flashcards', 'Quiz'].map(activity => <Link key={activity} className="button small" href={`/study?subject=${subject.id}&topic=${topic.id}&activity=${activity.toLowerCase()}`}>{activity}</Link>)}</div> : <p className="quiet">No sample resources for this topic. Document processing and AI-generated resources are planned for a later milestone.</p>}
      {!personal && <><div className="row wrap"><button className="button small" onClick={() => edit('rename')}>Rename topic</button><button className="button small danger" onClick={() => edit('remove')}>Remove topic</button></div>
      {incident.length > 0 && <div className="stack relation-list"><h3>Relationships</h3>{incident.map(edge => <div key={edge.id} className="relation-row"><small>{titleOf(edge.source)} {edge.kind === 'prerequisite' ? '→' : '–'} {titleOf(edge.target)}</small><button className="text-link" onClick={() => saveGraph(current => ({ ...current, edges: current.edges.filter(item => item.id !== edge.id) }))} aria-label={`Remove relationship between ${titleOf(edge.source)} and ${titleOf(edge.target)}`}>Remove</button></div>)}</div>}</>}
    </>}
    </aside></div>
    {editor && <Dialog title={editorTitle} onClose={() => setEditor(undefined)}><form className="stack page-gap" onSubmit={submit}>
      {editor === 'connect' ? <><label>From topic<select name="source" defaultValue={selected || graph.topics[0]?.id}>{graph.topics.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label><label>To topic<select name="target" defaultValue={graph.topics.find(item => item.id !== (selected || graph.topics[0]?.id))?.id}>{graph.topics.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label><label>Relationship type<select name="kind"><option value="prerequisite">Prerequisite → dependent</option><option value="related">Related topics</option></select></label></> : editor === 'remove' ? <p>Remove {topic?.title} and its relationships from this subject’s map? Existing scheduled sessions are kept.</p> : <label>Topic name<input name="title" maxLength={65} required defaultValue={editor === 'rename' ? topic?.title : ''} /></label>}
      {error && <State kind="error">{error}</State>}
      <button className="button primary">{editor === 'remove' ? 'Confirm removal' : editor === 'connect' ? 'Save relationship' : 'Save topic'}</button>
    </form></Dialog>}
  </div>;
}
