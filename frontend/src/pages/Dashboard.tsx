import { useAuth } from '../hooks/useAuth';

/**
 * Placeholder for Phase 1. This will grow into the real
 * "my reports" dashboard in Phase 6.
 */
const Dashboard = () => {
  const { user } = useAuth();

  return (
    <div className="mx-auto max-w-3xl px-6 py-16 text-center">
      <h1 className="text-2xl font-semibold text-slate-900">
        Welcome, {user?.name}
      </h1>
      <p className="mt-2 text-sm text-slate-500">
        You're logged in as <span className="font-medium">{user?.role}</span>{' '}
        ({user?.email}). This page proves the protected route and session
        restore are working — your real dashboard arrives in Phase 6.
      </p>
    </div>
  );
};

export default Dashboard;
