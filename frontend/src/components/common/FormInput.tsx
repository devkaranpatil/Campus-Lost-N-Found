/**
 * Reusable React UI component used by the frontend pages.
 *
 * File: frontend/src/components/common/FormInput.tsx
 */

import type { InputHTMLAttributes } from 'react';

interface FormInputProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
}

const FormInput = ({ label, id, className = '', ...rest }: FormInputProps) => {
  return (
    <div className="flex flex-col gap-1.5 text-left">
      <label htmlFor={id} className="form-label">
        {label}
      </label>
      <input
        id={id}
        {...rest}
        className={`form-control ${className}`}
      />
    </div>
  );
};

export default FormInput;
