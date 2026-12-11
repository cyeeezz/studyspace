'use client';

import { FileText, Upload, Clipboard, MoreHorizontal, ChevronLeft, ChevronRight } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Dialog, State } from '@/components/ui';
import { batchLimit, fileLimit, materialErrors, pasteLimit, textLimit, type Material, type SourceChunk } from '@/lib/materials/types';
import { TopicAnalysis } from './topic-analysis';
import type { AnalysisAvailability, ExistingTopic } from '@/lib/analysis/model';
import './materials.css';

type Preview = { document: Material; chunks: SourceChunk[] };
type Panel = { kind: 'paste' } | { kind: 'rename' | 'delete'; document: Material } | { kind: 'preview'; preview: Preview };

const statusLabels: Record<Material['status'], string> = {
  awaiting_upload: 'Upload pending', processing: 'Extracting text', ready: 'Ready for analysis',
  failed: 'Processing failed', unsupported: 'Unsupported or insufficient text', deleting: 'Removal pending',
};

function formatSize(bytes: number) {
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.ceil(bytes / 1024))} KB`;
}

export function MaterialPreview({ title, parts }: { title: string; parts: { label: string; content: string }[] }) {
  const [index, setIndex] = useState(0);
  const part = parts[index];
  return <div className="stack material-preview">
    <div className="row spread wrap"><strong>{part.label}</strong><small>{index + 1} of {parts.length}</small></div>
    <pre tabIndex={0} aria-label={`Extracted text for ${title}`}>{part.content}</pre>
    <div className="row spread">
      <button className="button" type="button" disabled={index === 0} onClick={() => setIndex(index - 1)}><ChevronLeft size={16} /> Previous</button>
      <button className="button" type="button" disabled={index === parts.length - 1} onClick={() => setIndex(index + 1)}>Next <ChevronRight size={16} /></button>
    </div>
  </div>;
}

function previewParts({ chunks }: Preview) {
  if (!chunks[0]?.page_number) return chunks.map((chunk, index) => ({ label: `Section ${index + 1}`, content: chunk.content }));
  const pages = new Map<number, { label: string; content: string }>();
  for (const chunk of chunks) {
    if (!chunk.page_number) continue;
    const page = pages.get(chunk.page_number) ?? { label: `Page ${chunk.page_number}`, content: '' };
    page.content += chunk.content.slice(Math.max(0, page.content.length - chunk.start_offset));
    pages.set(chunk.page_number, page);
  }
  return [...pages.values()];
}

export function PersonalMaterials({ subject, name, compact = false, embedded = false, topics = [], analysis = 'paused', initialMaterial }: { subject: string; name: string; compact?: boolean; embedded?: boolean; topics?: ExistingTopic[]; analysis?: AnalysisAvailability; initialMaterial?: string }) {
  const [documents, setDocuments] = useState<Material[] | null>(null);
  const [checkedAt, setCheckedAt] = useState(0);
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState('');
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState('');
  const [panel, setPanel] = useState<Panel>();
  const [dragging, setDragging] = useState(false);
  const [opened, setOpened] = useState(!compact);
  const operation = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const endpoint = `/account/materials/api?subject=${encodeURIComponent(subject)}`;

  const request = useCallback(async <ResponseType,>(action = '', id = '', init?: RequestInit): Promise<ResponseType> => {
    const response = await fetch(`${endpoint}&action=${encodeURIComponent(action)}&id=${encodeURIComponent(id)}`, {
      cache: 'no-store', ...init,
    });
    const data = await response.json();
    if (!response.ok) throw new Error(typeof data.error === 'string' ? data.error : 'The request did not finish. Try again.');
    return data;
  }, [endpoint]);

  useEffect(() => {
    if (!initialMaterial) return;
    let current = true;
    void request<Preview>('preview', initialMaterial).then(preview => {
      if (current) setPanel({ kind: 'preview', preview });
    }).catch(() => { if (current) setFailure('The cited material is unavailable.'); });
    return () => { current = false; };
  }, [initialMaterial, request]);

  const refresh = useCallback(async () => {
    try {
      const result = await request<{ documents: Material[] }>();
      setDocuments(result.documents);
      setCheckedAt(Date.now());
      setLoadError('');
    } catch (error) {
      setLoadError(error instanceof Error && error.name !== 'SyntaxError' ? error.message : 'Materials are temporarily unavailable.');
    }
  }, [request]);

  useEffect(() => {
    if (!opened) return;
    const initial = window.setTimeout(() => { void refresh(); }, 0);
    return () => window.clearTimeout(initial);
  }, [opened, refresh]);

  const active = busy || documents?.some(item => item.status === 'processing' && item.lease_until && Date.parse(item.lease_until) > checkedAt);
  useEffect(() => {
    if (!opened || !active) return;
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void refresh(); }, 2500);
    return () => window.clearInterval(timer);
  }, [opened, active, refresh]);

  async function run(message: string, action: () => Promise<void>) {
    if (operation.current) return;
    operation.current = true;
    setBusy(message);
    setFailure('');
    setNotice('');
    try {
      await action();
    } catch (error) {
      setFailure(error instanceof Error && error.name !== 'SyntaxError' ? error.message : 'The request did not finish. Try again.');
    } finally {
      await refresh();
      setBusy('');
      operation.current = false;
    }
  }

  function upload(files: FileList | File[]) {
    if (operation.current) return;
    const selected = Array.from(files);
    if (!selected.length) return;
    if (selected.length > batchLimit) {
      setFailure(`Choose up to ${batchLimit} files at a time.`);
      return;
    }
    void run('Uploading materials…', async () => {
      const errors: string[] = [];
      let duplicates = 0;
      for (const [index, file] of selected.entries()) {
        setBusy(`Uploading and preparing file ${index + 1} of ${selected.length}…`);
        try {
          if (!/\.(pdf|txt)$/i.test(file.name)) throw new Error('Choose a PDF or TXT file.');
          if (file.size < 1 || file.size > fileLimit) throw new Error('Choose a file between 1 byte and 3 MB.');
          const result = await request<{ duplicate: boolean }>('upload', '', {
            method: 'POST',
            headers: { 'Content-Type': file.type || 'application/octet-stream', 'X-Material-Name': encodeURIComponent(file.name) },
            body: file,
          });
          if (result.duplicate) duplicates++;
        } catch (error) {
          errors.push(`${file.name}: ${error instanceof Error && error.name !== 'SyntaxError' ? error.message : 'The upload did not finish.'}`);
        }
      }
      if (duplicates) setNotice('An existing copy was reused.');
      if (errors.length) setFailure(errors.join(' '));
    });
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!panel || (panel.kind !== 'paste' && panel.kind !== 'rename')) return;
    const form = new FormData(event.currentTarget);
    const title = encodeURIComponent(String(form.get('title') ?? ''));
    const text = String(form.get('text') ?? '');
    const paste = panel.kind === 'paste';
    if (paste && new TextEncoder().encode(text).length > pasteLimit) {
      setFailure('The pasted text is too large.');
      return;
    }
    void run(paste ? 'Preparing pasted text…' : 'Saving title…', async () => {
      const id = panel.kind === 'rename' ? panel.document.id : '';
      const result = await request<{ duplicate?: boolean }>(panel.kind, id, {
        method: 'POST', headers: { 'X-Material-Title': title, 'Content-Type': 'text/plain; charset=utf-8' }, body: paste ? text : undefined,
      });
      setPanel(undefined);
      if (result.duplicate) setNotice('An existing copy was reused.');
    });
  }

  const content = <div className="stack materials-content">
    <div className="materials-drop" data-dragging={dragging} onDragOver={event => { event.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)} onDrop={event => { event.preventDefault(); setDragging(false); if (!loadError) upload(event.dataTransfer.files); }}>
      <span className="materials-upload-icon"><Upload size={20} aria-hidden="true" /></span>
      <div className="stack materials-drop-copy"><strong>Drop files here or browse</strong>
        <small>Digital PDF or UTF-8 TXT · 3 MB each · up to {batchLimit} at a time</small>
        <div className="row wrap">
          <button type="button" className="button primary" disabled={!!busy || !!loadError} onClick={() => input.current?.click()}>Browse files</button>
          <button type="button" className="button" disabled={!!busy || !!loadError} onClick={() => { setFailure(''); setPanel({ kind: 'paste' }); }}><Clipboard size={16} /> Paste text</button>
        </div>
      </div>
      <input ref={input} type="file" hidden multiple accept=".pdf,.txt,application/pdf,text/plain" aria-label="Browse learning material files"
        onChange={event => { if (event.target.files) upload(event.target.files); event.target.value = ''; }} />
    </div>
    {busy && <div role="status"><State kind="loading">{busy}</State></div>}
    {notice && <div role="status"><State kind="success">{notice}</State></div>}
    {failure && <div role="alert"><State kind="error">{failure}</State></div>}
    {loadError && <div className="stack"><State kind="error">{loadError}</State><button type="button" className="button" onClick={() => void refresh()}>Reload materials</button></div>}
    {!documents && !loadError && !busy && <State kind="loading">Loading materials…</State>}
    {documents?.length === 0 && !busy && <State>No materials saved for {name} yet.</State>}
    {documents && documents.length > 0 && <ul className="list-clean material-list" aria-label="Saved materials">
      {documents.map(item => {
        const interrupted = item.status === 'processing' && !!item.lease_until && Date.parse(item.lease_until) <= checkedAt;
        const retry = interrupted || ['failed', 'awaiting_upload', 'unsupported'].includes(item.status);
        return <li className="material-row" key={item.id}>
          <FileText className="material-icon" size={19} aria-hidden="true" />
          <div className="material-row-main"><strong>{item.title}</strong>
            <small>{item.media_type === 'application/pdf' ? 'PDF' : item.source_type === 'paste' ? 'Pasted text' : 'TXT'}
              {item.page_count ? ` · ${item.page_count} ${item.page_count === 1 ? 'page' : 'pages'}` : ''} · {formatSize(item.byte_size)}</small>
            <span className="material-status" data-state={item.status}>{interrupted ? 'Processing interrupted' : statusLabels[item.status]}</span>
            {item.error_code && <small className="material-error">{materialErrors[item.error_code]}</small>}
          </div>
          <details className="material-actions">
            <summary aria-label={`Actions for ${item.title}`}><MoreHorizontal size={20} /></summary>
            <div className="stack">
              {item.status === 'ready' && <button className="button" disabled={!!busy} onClick={() => void run('Opening extracted text…', async () => {
                setPanel({ kind: 'preview', preview: await request<Preview>('preview', item.id) });
              })}>View extracted text</button>}
              {item.status !== 'deleting' && <button className="button" disabled={!!busy} onClick={() => { setFailure(''); setPanel({ kind: 'rename', document: item }); }}>Rename</button>}
              {item.source_type === 'file' && item.status !== 'deleting' && item.status !== 'awaiting_upload' && <a className="button" href={`${endpoint}&action=download&id=${item.id}`}>Download original</a>}
              {retry && <button className="button" disabled={!!busy} onClick={() => void run('Extracting text…', async () => { await request('retry', item.id, { method: 'POST' }); })}>Retry extraction</button>}
              <button className="button" disabled={!!busy} onClick={() => setPanel({ kind: 'delete', document: item })}>{item.status === 'deleting' ? 'Finish removal' : 'Delete material'}</button>
            </div>
          </details>
        </li>;
      })}
    </ul>}
    {panel && <Dialog title={panel.kind === 'preview' ? panel.preview.document.title : panel.kind === 'paste' ? 'Paste learning material' : panel.kind === 'rename' ? 'Rename material' : 'Delete material?'} onClose={() => setPanel(undefined)}>
      {panel.kind === 'preview' && <MaterialPreview title={panel.preview.document.title} parts={previewParts(panel.preview)} />}
      {(panel.kind === 'paste' || panel.kind === 'rename') && <form className="stack" onSubmit={save}>
        {failure && <div role="alert"><State kind="error">{failure}</State></div>}
        <label>Title<input name="title" maxLength={120} required defaultValue={panel.kind === 'rename' ? panel.document.title : ''} /></label>
        {panel.kind === 'paste' && <label>Study text<textarea name="text" rows={8} maxLength={textLimit} required /></label>}
        <button className="button primary" type="submit" disabled={!!busy}>{busy || (panel.kind === 'paste' ? 'Save and prepare text' : 'Save title')}</button>
      </form>}
      {panel.kind === 'delete' && <div className="stack"><p>Remove “{panel.document.title}” and its extracted text from this subject?</p>
        <div className="row wrap"><button className="button" onClick={() => setPanel(undefined)}>Cancel</button>
          <button className="button primary" onClick={() => {
            setPanel(undefined);
            void run('Removing material…', async () => { await request('delete', panel.document.id, { method: 'POST' }); });
          }}>Delete material</button></div>
      </div>}
    </Dialog>}
  </div>;

  if (compact) return <details className="personal-edit setup-optional" onToggle={event => { if (event.currentTarget.open) setOpened(true); }}>
    <summary>Import your notes</summary>{opened && <>{content}
      {/* Setup offers the same explicit analysis step as Subjects, so confirmed topics can be studied straight away. */}
      <TopicAnalysis setup subject={subject} documents={documents ?? []} topics={topics} availability={analysis} /></>}
  </details>;

  // Embedded in the subject's Materials tab, the tab provides the heading and the surrounding card.
  return <section className={embedded ? 'stack' : 'card stack'} id="materials">
    <div className="row spread wrap"><div>{!embedded && <h2>Materials</h2>}<p className="quiet">Private learning materials for {name}.</p></div>
      <a className="text-link" href={`/account/study?subject=${encodeURIComponent(subject)}`}>Open Study</a></div>
    {content}
    <TopicAnalysis subject={subject} documents={documents ?? []} topics={topics} availability={analysis} />
  </section>;
}
