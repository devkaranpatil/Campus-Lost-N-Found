import type { ReactNode } from 'react';

const PageHeader = ({ kicker, title, subtitle, actions }: { kicker: string; title: string; subtitle?: ReactNode; actions?: ReactNode }) => (
  <header className="page-hero">
    <div className="min-w-0">
      <p className="page-kicker">{kicker}</p>
      <h1 className="page-title break-words">{title}</h1>
      {subtitle && <p className="page-subtitle">{subtitle}</p>}
    </div>
    {actions && <div className="page-actions">{actions}</div>}
  </header>
);

export default PageHeader;
