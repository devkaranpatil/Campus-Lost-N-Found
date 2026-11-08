import { getAllowedEmailDomains } from '../config/env';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** True when sign-up is open to this address's domain. */
export const isAllowedEmailDomain = (email: string) => {
  const allowed = getAllowedEmailDomains();
  if (allowed.length === 0) return true;
  const domain = email.split('@').pop()?.toLowerCase() || '';
  return allowed.includes(domain);
};

export const validateNewPassword = (password: unknown, confirmPassword: unknown) => {
  const errors: string[] = [];
  if (typeof password !== 'string' || password.length < 8) {
    errors.push('Password must be at least 8 characters');
  }
  if (typeof confirmPassword !== 'string' || confirmPassword !== password) {
    errors.push('Passwords do not match');
  }
  return errors;
};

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
  } else if (!isAllowedEmailDomain(email)) {
    errors.push(`Please register with your campus email (${getAllowedEmailDomains().map((domain) => `@${domain}`).join(' or ')})`);
  }

  errors.push(...validateNewPassword(password, confirmPassword));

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
