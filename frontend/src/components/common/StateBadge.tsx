import type { Tone } from '../../custody/states';

/** A state in words. Blue means ready to go, red means a problem, grey means finished. */
const StateBadge = ({ label, tone }: { label: string; tone: Tone }) => <span className={`state state--${tone}`}>{label}</span>;

export default StateBadge;
