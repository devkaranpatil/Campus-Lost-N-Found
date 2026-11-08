import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { verifyEmailRequest } from '../api/auth';
import { useAuth } from '../hooks/useAuth';
import type { User } from '../types/user';
import { getErrorMessage } from '../utils/getErrorMessage';

const VerifyEmail = () => {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const { user, setUser } = useAuth();
  const [state, setState] = useState<'working' | 'done' | 'error'>(token ? 'working' : 'error');
  const [message, setMessage] = useState(token ? '' : 'This link is missing its token.');
  const [verifiedUser, setVerifiedUser] = useState<User | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true;
    verifyEmailRequest(token)
      .then((verified) => {
        setState('done');
        setVerifiedUser(verified);
      })
      .catch((err) => {
        setState('error');
        setMessage(getErrorMessage(err, 'This verification link is invalid or has expired'));
      });
  }, [token]);

  // The session may finish loading after the link is verified; update it
  // then, if it's the same account, so the "confirm your email" banner clears.
  useEffect(() => {
    if (verifiedUser && user?.id === verifiedUser.id && !user.emailVerified) setUser(verifiedUser);
  }, [verifiedUser, user, setUser]);

  return (
    <main className="min-h-[calc(100vh-73px)] bg-slate-50 px-6 py-16">
      <section className="mx-auto max-w-md rounded-lg border border-slate-200 bg-white p-8 shadow-sm">
        <h1 className="text-2xl font-semibold text-slate-950">Email verification</h1>
        {state === 'working' && <p className="mt-3 text-sm text-slate-600">Confirming your email…</p>}
        {state === 'done' && (
          <>
            <p className="mt-3 text-sm text-slate-600">Your email is confirmed. You can now post reports and claims.</p>
            <Link to={user ? '/dashboard' : '/login'} className="mt-6 inline-block text-sm font-semibold text-slate-950 underline">
              {user ? 'Go to your dashboard' : 'Sign in'}
            </Link>
          </>
        )}
        {state === 'error' && (
          <>
            <p className="mt-3 text-sm text-red-600">{message}</p>
            <p className="mt-3 text-sm text-slate-600">Sign in and use “Resend email” on the banner to get a fresh link.</p>
            <Link to={user ? '/dashboard' : '/login'} className="mt-6 inline-block text-sm font-semibold text-slate-950 underline">
              {user ? 'Back to dashboard' : 'Sign in'}
            </Link>
          </>
        )}
      </section>
    </main>
  );
};

export default VerifyEmail;
