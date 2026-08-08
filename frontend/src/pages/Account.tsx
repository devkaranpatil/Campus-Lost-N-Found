/**
 * Frontend page component rendered by the application router.
 *
 * File: frontend/src/pages/Account.tsx
 */

import { useAuth } from '../hooks/useAuth';
import Icon from '../components/common/Icon';

const Account = () => {
  const { user } = useAuth();

  const initials = user?.name
    .split(' ')
    .map((name) => name[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <main className="min-h-[calc(100vh-73px)] bg-slate-50">
      <section className="mx-auto max-w-3xl px-6 py-10">
        <p className="text-sm font-semibold uppercase tracking-wide text-slate-500">Account</p>
        <h1 className="mt-2 text-3xl font-semibold text-slate-950">Your profile</h1>
        <p className="mt-2 text-sm text-slate-600">
          Details tied to your CampusFind account.
        </p>

        <div className="mt-8 flex items-center gap-4 rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-slate-900 text-lg font-semibold text-white">
            {initials}
          </span>
          <div>
            <h2 className="text-lg font-semibold text-slate-950">{user?.name}</h2>
            <p className="text-sm text-slate-500">
              {user?.role === 'ADMIN' ? 'Campus security' : 'Campus member'}
            </p>
          </div>
        </div>

        <div className="mt-6 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center gap-3 px-6 py-4">
            <Icon name="user" size={18} className="text-slate-400" />
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Name</p>
              <p className="text-sm text-slate-900">{user?.name}</p>
            </div>
          </div>
          <div className="flex items-center gap-3 px-6 py-4">
            <Icon name="mail" size={18} className="text-slate-400" />
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Email</p>
              <p className="text-sm text-slate-900">{user?.email}</p>
            </div>
          </div>
          <div className="flex items-center gap-3 px-6 py-4">
            <Icon name="shield" size={18} className="text-slate-400" />
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Role</p>
              <p className="text-sm text-slate-900">
                {user?.role === 'ADMIN' ? 'Guard / Admin' : 'Student'}
              </p>
            </div>
          </div>
        </div>

        <p className="mt-6 text-xs text-slate-400">
          Editing your name and email isn't available yet — that needs a small backend addition
          (a PATCH endpoint for the user profile). Let me know if you want that added.
        </p>
      </section>
    </main>
  );
};

export default Account;
