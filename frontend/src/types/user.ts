export type UserRole = 'STUDENT' | 'GUARD' | 'ADMIN' | 'PRINCIPAL';

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  /** false until the account's email link has been opened */
  emailVerified: boolean;
  /** Set by a guard: the student can browse but not post. */
  suspended?: boolean;
  suspendedReason?: string;
}
