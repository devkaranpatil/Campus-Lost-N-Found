/**
 * Reusable React UI component used by the frontend pages.
 *
 * File: frontend/src/components/common/EmptyState.tsx
 */

import type { ReactNode } from 'react';
import Icon, { type IconName } from './Icon';

interface EmptyStateProps {
  title: string;
  message: string;
  action?: ReactNode;
  icon?: IconName;
}

const EmptyState = ({ title, message, action, icon = 'search' }: EmptyStateProps) => {
  return (
    <div className="empty-state">
      <div className="empty-state-mark" aria-hidden="true"><Icon name={icon} size={20} /></div>
      <h2>{title}</h2>
      <p>{message}</p>
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
};

export default EmptyState;
