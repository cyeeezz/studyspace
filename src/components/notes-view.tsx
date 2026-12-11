import type { ReactNode } from 'react';
import type { SourceView } from '@/lib/learning-resources/model';
import './notes-view.css';

// A small, safe Markdown subset for compiled notes. Text is rendered as React text nodes, never as HTML.
// Supported: ## and ### headings, paragraphs, - and 1. lists, > quotes, ``` code, $$ formula blocks, | tables,
// **bold**, `code`, [n] source markers and a final "Sources: [1] [2]" line per section.
function inline(text: string, sources: Map<number, SourceView> | null, key: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`|\[\d{1,2}\])/g).filter(Boolean).map((part, index) => {
    const id = `${key}-${index}`;
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return <strong key={id}>{part.slice(2, -2)}</strong>;
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) return <code key={id}>{part.slice(1, -1)}</code>;
    const marker = /^\[(\d{1,2})\]$/.exec(part);
    if (marker && sources) {
      const source = sources.get(Number(marker[1]));
      if (!source) return <sup key={id} className="notes-cite" title="Source unavailable">[{marker[1]}?]</sup>;
      return <sup key={id} className="notes-cite" data-removed={source.removed || undefined}>
        <a href={`#source-${source.ordinal}`} title={source.removed ? `${source.title} (removed)` : `${source.title}, ${source.location}`}>[{source.ordinal}]</a>
      </sup>;
    }
    return part;
  });
}

export function NotesBody({ body, sources }: { body: string; sources?: SourceView[] }) {
  const map = sources ? new Map(sources.map(source => [source.ordinal, source])) : null;
  const lines = body.replace(/\r\n?/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let paragraph: string[] = [];
  const flush = () => {
    if (paragraph.length) blocks.push(<p key={`p${blocks.length}`}>{inline(paragraph.join(' '), map, `p${blocks.length}`)}</p>);
    paragraph = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    const key = `b${blocks.length}`;
    const collect = (test: (value: string) => boolean) => { const items: string[] = []; while (i < lines.length && test(lines[i].trim())) items.push(lines[i++].trim()); i--; return items; };
    if (trimmed.startsWith('```')) {
      flush();
      const code: string[] = [];
      for (i++; i < lines.length && !lines[i].trim().startsWith('```'); i++) code.push(lines[i]);
      blocks.push(<pre key={key} className="notes-code"><code>{code.join('\n')}</code></pre>);
    } else if (trimmed === '$$') {
      flush();
      const formula: string[] = [];
      for (i++; i < lines.length && lines[i].trim() !== '$$'; i++) formula.push(lines[i]);
      blocks.push(<div key={key} className="notes-formula" role="math" aria-label={formula.join(' ')}><code>{formula.join('\n')}</code></div>);
    } else if (/^#{2,3}\s/.test(trimmed)) {
      flush();
      const level = trimmed.startsWith('###') ? 4 : 3;
      const text = trimmed.replace(/^#{2,3}\s+/, '');
      blocks.push(level === 3 ? <h3 key={key}>{inline(text, map, key)}</h3> : <h4 key={key}>{inline(text, map, key)}</h4>);
    } else if (/^Sources:\s*(\[\d{1,2}\]\s*,?\s*)+$/.test(trimmed)) {
      flush();
      blocks.push(<p key={key} className="notes-sources quiet">Sources {inline(trimmed.replace(/^Sources:\s*/, ''), map, key)}</p>);
    } else if (trimmed.startsWith('>')) {
      flush();
      const quote = collect(value => value.startsWith('>')).map(value => value.replace(/^>\s?/, ''));
      blocks.push(<blockquote key={key}>{inline(quote.join(' '), map, key)}</blockquote>);
    } else if (/^[-*]\s/.test(trimmed)) {
      flush();
      const items = collect(value => /^[-*]\s/.test(value));
      blocks.push(<ul key={key}>{items.map((item, index) => <li key={index}>{inline(item.replace(/^[-*]\s+/, ''), map, `${key}-${index}`)}</li>)}</ul>);
    } else if (/^\d+[.)]\s/.test(trimmed)) {
      flush();
      const items = collect(value => /^\d+[.)]\s/.test(value));
      blocks.push(<ol key={key}>{items.map((item, index) => <li key={index}>{inline(item.replace(/^\d+[.)]\s+/, ''), map, `${key}-${index}`)}</li>)}</ol>);
    } else if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      flush();
      const rows = collect(value => value.startsWith('|') && value.endsWith('|'))
        .filter(row => !/^\|(\s*:?-{3,}:?\s*\|)+$/.test(row))
        .map(row => row.slice(1, -1).split('|').map(cell => cell.trim()));
      const [head, ...rest] = rows;
      blocks.push(<div key={key} className="notes-table"><table>
        {head && <thead><tr>{head.map((cell, index) => <th key={index} scope="col">{inline(cell, map, `${key}-h${index}`)}</th>)}</tr></thead>}
        <tbody>{rest.map((row, r) => <tr key={r}>{row.map((cell, c) => <td key={c}>{inline(cell, map, `${key}-${r}-${c}`)}</td>)}</tr>)}</tbody>
      </table></div>);
    } else if (!trimmed) flush();
    else paragraph.push(trimmed);
  }
  flush();
  return <div className="notes-body notes-markdown">{blocks}</div>;
}

export function SourceList({ sources }: { sources: SourceView[] }) {
  if (!sources.length) return null;
  return <details className="personal-edit notes-source-list"><summary>Sources ({sources.length})</summary>
    <ol className="stack">{sources.map(source => <li key={source.ordinal} id={`source-${source.ordinal}`} value={source.ordinal}>
      {source.removed ? <span className="quiet">{source.title} · {source.location} · Source removed</span>
        : source.href ? <a className="text-link" href={source.href}>{source.title} · {source.location}</a> : <span>{source.title} · {source.location}</span>}
    </li>)}</ol>
  </details>;
}
