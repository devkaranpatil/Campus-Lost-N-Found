import type { ReactNode } from 'react';

interface EmptyStateProps {
  title: string;
  message: string;
  action?: ReactNode;
}

const EmptyState = ({ title, message, action }: EmptyStateProps) => {
  return (
    <div className="empty-state">
      <div className="empty-state-mark" aria-hidden="true">⌕</div>
      <h2>{title}</h2>
      <p>{message}</p>
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
};

export default EmptyState;
