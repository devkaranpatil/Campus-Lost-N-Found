import type { ReactNode } from 'react';

/** A titled card. */
const Panel = ({ title, note, children, className = '' }: { title?: string; note?: ReactNode; children: ReactNode; className?: string }) => (
  <section className={`panel ${className}`}>
    {title && <h2>{title}</h2>}
    {note && <p className="mt-1 text-sm text-slate-600">{note}</p>}
    <div className={title || note ? 'mt-4' : ''}>{children}</div>
  </section>
);

export default Panel;
