/**
 * Contains request validation rules for auth.
 *
 * File: backend/src/validators/auth.validator.ts
 */

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

export const validateRegisterInput = (body: {
  name?: unknown;
  email?: unknown;
  password?: unknown;
  confirmPassword?: unknown;
}): ValidationResult => {
  const errors: string[] = [];
  const { name, email, password, confirmPassword } = body;

  if (typeof name !== 'string' || name.trim().length < 2) {
    errors.push('Name must be at least 2 characters');
  }

  if (typeof email !== 'string' || !EMAIL_REGEX.test(email)) {
    errors.push('A valid email is required');
  }

  if (typeof password !== 'string' || password.length < 8) {
    errors.push('Password must be at least 8 characters');
  }

  if (typeof confirmPassword !== 'string' || confirmPassword !== password) {
    errors.push('Passwords do not match');
  }

  return { valid: errors.length === 0, errors };
};

export const validateLoginInput = (body: {
  email?: unknown;
  password?: unknown;
  guardLogin?: unknown;
}): ValidationResult => {
  const errors: string[] = [];
  const { email, password } = body;

  if (typeof email !== 'string' || !EMAIL_REGEX.test(email)) {
    errors.push('A valid email is required');
  }

  if (typeof password !== 'string' || password.length === 0) {
    errors.push('Password is required');
  }

  if (body.guardLogin !== undefined && typeof body.guardLogin !== 'boolean') {
    errors.push('Guard login selection is invalid');
  }

  return { valid: errors.length === 0, errors };
};
