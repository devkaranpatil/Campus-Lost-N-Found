/**
 * Reusable React UI component used by the frontend pages.
 *
 * File: frontend/src/components/common/Logo.tsx
 */

type LogoProps = {
  size?: number;
  className?: string;
};

/**
 * Geometric mark: a location pin with a return arrow cut through it —
 * "something lost, on its way back to a place." No gradients, no
 * decoration — just two shapes that read at 16px and at favicon size.
 */
const Logo = ({ size = 22, className }: LogoProps) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 32 32"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <path
      d="M16 3C10.477 3 6 7.395 6 12.813 6 20.25 16 29 16 29s10-8.75 10-16.188C26 7.395 21.523 3 16 3Z"
      fill="currentColor"
    />
    <path
      d="M11.8 13.6c1.3-2 3.6-3.2 6-3l3.6.3-1.4-1.8 1.5-1.2 3.1 3.9-3.6 3.2-1.3-1.4 1.4-1.2-2.9-.2c-1.8-.1-3.5.7-4.5 2.2l-1.9-.8Z"
      fill="var(--surface)"
    />
  </svg>
);

export default Logo;
