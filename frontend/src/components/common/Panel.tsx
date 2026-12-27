import type { ReactNode } from 'react';

/** A titled card. */
const Panel = ({ title, note, children, className = '' }: { title?: string; note?: ReactNode; children: ReactNode; className?: string }) => (
  <section className={`rounded-lg border border-slate-200 bg-white p-5 shadow-sm ${className}`}>
    {title && <h2 className="text-lg font-semibold text-slate-950">{title}</h2>}
    {note && <p className="mt-1 text-sm text-slate-600">{note}</p>}
    <div className={title || note ? 'mt-4' : ''}>{children}</div>
  </section>
);

export default Panel;
