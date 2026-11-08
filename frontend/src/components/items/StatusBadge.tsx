import type { ClaimStatus } from '../../types/claim';
import type { ItemStatus, ItemType } from '../../types/item';

interface StatusBadgeProps {
  status?: ItemStatus;
  type?: ItemType;
  /** A claim's own state; never shown as an item status. */
  claim?: ClaimStatus;
}

const statusBadges: Record<ItemStatus, [string, string]> = {
  OPEN: ['Open', 'status-badge--open'],
  CLAIMED: ['Claimed', 'status-badge--claimed'],
  RETURNED: ['Returned', 'status-badge--returned'],
  ARCHIVED: ['Archived', 'status-badge--archived'],
};

const typeBadges: Record<ItemType, [string, string]> = {
  LOST: ['Lost', 'status-badge--lost'],
  FOUND: ['Found', 'status-badge--found'],
};

const claimBadges: Record<ClaimStatus, [string, string]> = {
  PENDING: ['Pending review', 'status-badge--claimed'],
  ACCEPTED: ['Accepted', 'status-badge--open'],
  REJECTED: ['Not accepted', 'status-badge--rejected'],
  WITHDRAWN: ['Withdrawn', 'status-badge--archived'],
};

const StatusBadge = ({ status, type, claim }: StatusBadgeProps) => {
  const [label, className] = claim
    ? claimBadges[claim]
    : status
      ? statusBadges[status]
      : type
        ? typeBadges[type]
        : ['', ''];

  return <span className={`status-badge ${className}`}>{label}</span>;
};

export default StatusBadge;
