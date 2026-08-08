/**
 * TypeScript interface and type declarations used by the frontend.
 *
 * File: frontend/src/types/user.ts
 */

export type UserRole = 'USER' | 'ADMIN';

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}
