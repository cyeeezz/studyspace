import type { ComponentType } from 'react';
import type { Colour } from '@/lib/demo';

// Profile statistics, shared by the demo (sample values) and the personal workspace (persisted values).
export type Metric = { label: string; value: string | number; detail?: string; Icon: ComponentType<{ size?: number }>; colour: Colour };

export function MetricGrid({ metrics }: { metrics: Metric[] }) {
  return <div className={`metric-grid page-gap${metrics.length === 4 ? ' metric-grid-four' : ''}`}>{metrics.map(({ label, value, detail, Icon, colour }) => <article className="card metric" key={label}>
    <span className={`metric-icon tone-${colour}`}><Icon size={19} /></span><div><small>{label}</small><strong>{value}</strong>{detail && <small className="quiet">{detail}</small>}</div>
  </article>)}</div>;
}
