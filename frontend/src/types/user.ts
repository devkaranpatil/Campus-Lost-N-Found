export type UserRole = 'STUDENT' | 'GUARD' | 'ADMIN' | 'PRINCIPAL';

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  /** false until the account's email link has been opened */
  emailVerified: boolean;
  /** Set by an admin or the principal: this person can read but not act. */
  suspended?: boolean;
  suspendedReason?: string;
}
