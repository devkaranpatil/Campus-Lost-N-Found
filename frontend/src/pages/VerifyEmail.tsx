import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import ResendLink from '../components/common/ResendLink';
import { useAuth } from '../hooks/useAuth';

/**
 * The confirmation link from Supabase lands here already signed in (supabase-js
 * reads the session from the URL). Nothing to submit - just say so.
 */
const VerifyEmail = () => {
  const { user, loading } = useAuth();
  const [waited, setWaited] = useState(false);
  const linkError = new URLSearchParams(window.location.hash.slice(1)).get('error_description')
    ?? new URLSearchParams(window.location.search).get('error_description');

  useEffect(() => {
    const timer = setTimeout(() => setWaited(true), 2500);
    return () => clearTimeout(timer);
  }, []);

  const confirmed = Boolean(user);
  const pending = !confirmed && !linkError && (loading || !waited);

  return (
    <main className="min-h-[60vh] px-6 py-16">
      <section className="mx-auto max-w-md rounded-lg border border-slate-200 bg-white p-8 shadow-sm">
        <h1 className="text-2xl font-semibold text-slate-950">Email verification</h1>
        {pending && <p className="mt-3 text-sm text-slate-600">Confirming your email…</p>}
        {confirmed && (
          <>
            <p className="mt-3 text-sm text-slate-600">Your email is confirmed and you're signed in. You can now ask about lost items.</p>
            <Link to="/dashboard" className="mt-6 inline-block text-sm font-semibold text-slate-950 underline">Continue</Link>
          </>
        )}
        {!confirmed && !pending && (
          <>
            <p className="mt-3 text-sm text-red-600">{linkError || 'This verification link is invalid or has expired'}</p>
            <p className="mt-3 text-sm text-slate-600">If you already confirmed your email, just sign in. Otherwise we can send a new link.</p>
            <ResendLink />
            <Link to="/login" className="mt-6 inline-block text-sm font-semibold text-slate-950 underline">Sign in</Link>
          </>
        )}
      </section>
    </main>
  );
};

export default VerifyEmail;
