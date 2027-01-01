import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { getMeRequest } from '../api/auth';
import { returnPlace } from '../api/social';
import { afterSignIn } from '../custody/roles';
import { useAuth } from '../hooks/useAuth';
import { getErrorMessage } from '../utils/getErrorMessage';

/** What the provider or Supabase put in the address when sign-in did not work. */
const readError = () => {
  const found = [window.location.hash.slice(1), window.location.search].map((part) => new URLSearchParams(part)).find((params) => params.has('error') || params.has('error_description'));
  if (!found) return '';
  const detail = found.get('error_description') ?? '';
  return found.get('error') === 'access_denied' && !/campus email/i.test(detail) ? 'Sign-in was cancelled.' : detail || 'Sign-in did not work.';
};

/** Google, Facebook and the link in a sign-in email lead here; supabase-js has already read the session. */
const AuthCallback = () => {
  const { user, loading, setUser } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState(readError);

  useEffect(() => {
    if (error || loading) return;
    if (user) { navigate(afterSignIn(user.role, returnPlace()), { replace: true }); return; }
    let active = true;
    getMeRequest().then((me) => active && setUser(me)).catch((err) => active && setError(getErrorMessage(err, 'Sign-in did not work.')));
    return () => { active = false; };
  }, [error, loading, user, navigate, setUser]);

  return (
    <main className="min-h-[60vh] px-6 py-16">
      <section className="mx-auto max-w-md rounded-lg border border-slate-200 bg-white p-8 shadow-sm">
        <h1 className="text-2xl font-semibold text-slate-950">Signing you in</h1>
        {error ? (
          <>
            <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>
            <Link to="/login" className="mt-6 inline-block text-sm font-semibold text-slate-950 underline">Back to sign in</Link>
          </>
        ) : <p role="status" className="mt-3 text-sm text-slate-600">One moment…</p>}
      </section>
    </main>
  );
};

export default AuthCallback;
