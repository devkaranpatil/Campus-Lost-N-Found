/**
 * Declares Express API routes for ProtectedRoute.tsx.
 *
 * File: frontend/src/routes/ProtectedRoute.tsx
 */

import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import type { UserRole } from '../types/user';

interface ProtectedRouteProps {
  role?: UserRole;
}

/**
 * Wrap protected routes with this via <Route element={<ProtectedRoute />}>.
 * Waits for the initial auth check (loading) before deciding, so a
 * page refresh doesn't briefly bounce a logged-in user to /login.
 *
 * Pass `role="ADMIN"` to also gate a route to a specific role - a
 * signed-in user without that role is sent back to /dashboard rather
 * than /login, since they are authenticated, just not authorized.
 */
const ProtectedRoute = ({ role }: ProtectedRouteProps) => {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-sm text-slate-400">
        Loading...
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (role && user.role !== role) {
    return <Navigate to="/dashboard" replace />;
  }

  return <Outlet />;
};

export default ProtectedRoute;
