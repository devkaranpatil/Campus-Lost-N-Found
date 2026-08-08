/**
 * Reusable React UI component used by the frontend pages.
 *
 * File: frontend/src/components/common/Button.tsx
 */

import type { ButtonHTMLAttributes, ReactNode } from 'react';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'quiet';
  loading?: boolean;
  icon?: ReactNode;
  iconPosition?: 'start' | 'end';
}

const variantStyles: Record<NonNullable<ButtonProps['variant']>, string> = {
  primary: 'app-button--primary',
  secondary: 'app-button--secondary',
  quiet: 'app-button--quiet',
};

const Button = ({
  variant = 'primary',
  loading = false,
  disabled,
  children,
  className = '',
  icon,
  iconPosition = 'start',
  ...rest
}: ButtonProps) => {
  return (
    <button
      disabled={disabled || loading}
      className={`app-button ${variantStyles[variant]} ${className}`}
      {...rest}
    >
      {loading ? (
        <><span className="button-spinner" /> Please wait...</>
      ) : (
        <>
          {icon && iconPosition === 'start' ? <span className="button-icon">{icon}</span> : null}
          {children}
          {icon && iconPosition === 'end' ? <span className="button-icon">{icon}</span> : null}
        </>
      )}
    </button>
  );
};

export default Button;
