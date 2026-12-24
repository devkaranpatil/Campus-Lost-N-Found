import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { homeFor } from '../custody/roles';
import { useAuth } from '../hooks/useAuth';
import type { UserRole } from '../types/user';

/**
 * Waits for the first sign-in check, so a page refresh doesn't bounce a
 * signed-in user to /login. With `roles`, anyone else goes to their own home
 * page. This is convenience only: the database refuses the wrong role itself.
 */
const ProtectedRoute = ({ roles }: { roles?: UserRole[] }) => {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <div className="flex min-h-[50vh] items-center justify-center text-sm text-slate-500" role="status">Loading…</div>;
  if (!user) return <Navigate to="/login" state={{ from: location }} replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to={homeFor(user.role)} replace />;
  return <Outlet />;
};

export default ProtectedRoute;
