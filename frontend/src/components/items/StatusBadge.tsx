/**
 * Reusable React UI component used by the frontend pages.
 *
 * File: frontend/src/components/items/StatusBadge.tsx
 */

import type { ItemStatus, ItemType } from '../../types/item';

interface StatusBadgeProps {
  status?: ItemStatus;
  type?: ItemType;
}

const statusStyles: Record<ItemStatus, string> = {
  OPEN: 'status-badge--open',
  CLAIMED: 'status-badge--claimed',
  RETURNED: 'status-badge--returned',
};

const typeStyles: Record<ItemType, string> = {
  LOST: 'status-badge--lost',
  FOUND: 'status-badge--found',
};

const StatusBadge = ({ status, type }: StatusBadgeProps) => {
  const label = status || type;
  const className = status
    ? statusStyles[status]
    : type
      ? typeStyles[type]
      : 'bg-slate-100 text-slate-600 ring-slate-200';

  return (
    <span
      className={`status-badge ${className}`}
    >
      {label}
    </span>
  );
};

export default StatusBadge;
