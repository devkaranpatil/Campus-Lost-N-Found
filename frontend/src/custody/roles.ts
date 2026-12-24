import type { UserRole } from '../types/user';

const HOMES: Record<UserRole, string> = { STUDENT: '/requests', GUARD: '/desk', ADMIN: '/admin', PRINCIPAL: '/principal' };
const LABELS: Record<UserRole, string> = { STUDENT: 'Student', GUARD: 'Guard', ADMIN: 'College admin', PRINCIPAL: 'Principal' };

/** The first page for a role. Signed-out visitors get the home page. */
export const homeFor = (role?: UserRole) => (role ? HOMES[role] : '/');

/** The page someone asked for before signing in, or their home page. Routes check the role again. */
export const afterSignIn = (role: UserRole, from?: { pathname: string; search?: string }) =>
  from ? `${from.pathname}${from.search ?? ''}` : homeFor(role);

export const roleLabel = (role: UserRole) => LABELS[role];
