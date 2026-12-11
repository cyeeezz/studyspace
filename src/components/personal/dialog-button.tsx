'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Dialog } from '@/components/ui';

// Opens server-rendered forms in the same dialog the demo uses for Add subject and Edit, closing after a save.
export function DialogButton({ label, title, icon, primary, children }: { label: string; title: string; icon?: ReactNode; primary?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = body.current;
    if (!open || !element) return;
    const close = () => setOpen(false);
    element.addEventListener('personal-saved', close);
    return () => element.removeEventListener('personal-saved', close);
  }, [open]);
  return <>
    <button className={`button ${primary ? 'primary' : ''}`} onClick={() => setOpen(true)}>{icon}{label}</button>
    {open && <Dialog title={title} onClose={() => setOpen(false)}><div ref={body} className="stack page-gap">{children}</div></Dialog>}
  </>;
}
