const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

export const validateRegisterInput = (body: {
  name?: unknown;
  email?: unknown;
  password?: unknown;
}): ValidationResult => {
  const errors: string[] = [];
  const { name, email, password } = body;

  if (typeof name !== 'string' || name.trim().length < 2) {
    errors.push('Name must be at least 2 characters');
  }

  if (typeof email !== 'string' || !EMAIL_REGEX.test(email)) {
    errors.push('A valid email is required');
  }

  if (typeof password !== 'string' || password.length < 8) {
    errors.push('Password must be at least 8 characters');
  }

  return { valid: errors.length === 0, errors };
};

export const validateLoginInput = (body: {
  email?: unknown;
  password?: unknown;
}): ValidationResult => {
  const errors: string[] = [];
  const { email, password } = body;

  if (typeof email !== 'string' || !EMAIL_REGEX.test(email)) {
    errors.push('A valid email is required');
  }

  if (typeof password !== 'string' || password.length === 0) {
    errors.push('Password is required');
  }

  return { valid: errors.length === 0, errors };
};
