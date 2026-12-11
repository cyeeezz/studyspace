import Link from 'next/link';
import { State } from '@/components/ui';
import { format, fromKey } from '@/lib/demo';

export function WorkspaceUnavailable({ showTitle = true }: { showTitle?: boolean }) {
  return <div className="narrow stack">
    {showTitle && <h1>Personal workspace</h1>}
    <State kind="error">Personal data is unavailable. Try refreshing. If this is a new development workspace, check that its database migration has been applied.</State>
    <Link className="button" href="/demo">Explore demo</Link>
  </div>;
}

export function examLabel(date: string) {
  return format(fromKey(date), { dateStyle: 'medium' });
}
