type LogoProps = { size?: number; className?: string };

/** The two halves of the mark: the lost report and the found item, meeting. */
export const LOST_HALF = 'M30 8a22 22 0 0 0 0 44z';
export const FOUND_HALF = 'M34 12a22 22 0 0 1 0 44z';

/** On dark surfaces a parent with `.on-deep` turns the first half white. */
const Logo = ({ size = 26, className }: LogoProps) => (
  <svg width={size} height={size} viewBox="6 6 52 52" className={className} aria-hidden="true">
    <path d={LOST_HALF} fill="var(--logo-lost, var(--brand))" />
    <path d={FOUND_HALF} fill="var(--yellow)" />
  </svg>
);

/** Logo and name together. */
export const Wordmark = ({ size }: { size?: number }) => <><Logo size={size} /><span>Refound</span></>;

export default Logo;
