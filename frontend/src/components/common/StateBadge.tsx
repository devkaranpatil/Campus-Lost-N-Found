import type { caseState } from '../../custody/states';

/** A coloured label for a request or item state. */
const StateBadge = ({ label, tone }: ReturnType<typeof caseState>) => <span className={`status-badge status-badge--${tone}`}>{label}</span>;

export default StateBadge;
