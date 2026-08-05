import type { ItemStatus, ItemType } from '../../types/item';

interface StatusBadgeProps {
  status?: ItemStatus;
  type?: ItemType;
}

const statusStyles: Record<ItemStatus, string> = {
  OPEN: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  CLAIMED: 'bg-amber-50 text-amber-700 ring-amber-200',
  RETURNED: 'bg-slate-100 text-slate-600 ring-slate-200',
};

const typeStyles: Record<ItemType, string> = {
  LOST: 'bg-rose-50 text-rose-700 ring-rose-200',
  FOUND: 'bg-blue-50 text-blue-700 ring-blue-200',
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
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${className}`}
    >
      {label}
    </span>
  );
};

export default StatusBadge;
