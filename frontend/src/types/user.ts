export type UserRole = 'USER' | 'ADMIN';

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  /** false until the account's email link has been opened */
  emailVerified: boolean;
}
