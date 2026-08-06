import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import FormInput from '../components/common/FormInput';
import Button from '../components/common/Button';
import { getErrorMessage } from '../utils/getErrorMessage';

const Login = () => {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  const guardLogin = searchParams.get('mode') === 'guard';
  const [email, setEmail] = useState(guardLogin ? 'guard@pict.edu' : '');
  const [password, setPassword] = useState(guardLogin ? 'pict123' : '');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const from = (location.state as { from?: Location })?.from?.pathname;
  const signInLabel = guardLogin ? 'Guard Sign In' : 'Student Sign In';
  const emailPlaceholder = guardLogin ? 'guard@pict.edu' : 'student@pict.edu';

  useEffect(() => {
    if (guardLogin) {
      setEmail('guard@pict.edu');
      setPassword('pict123');
    } else {
      setEmail('');
      setPassword('');
    }
  }, [guardLogin]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const loggedInUser = await login(email, password, guardLogin);
      const destination = from || (guardLogin && loggedInUser.role === 'ADMIN' ? '/admin' : '/dashboard');
      navigate(destination, { replace: true });
    } catch (err) {
      setError(getErrorMessage(err, 'Login failed'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="flex min-h-[calc(100vh-73px)] items-center justify-center bg-slate-50 px-3 py-8 sm:px-6">
      <section className="w-full max-w-[520px] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        {guardLogin && <div className="h-1.5 bg-slate-900" />}
        <div className="px-8 py-12 sm:px-12">
        <div className="text-center">
          {guardLogin ? (
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-900 text-white" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-6 w-6">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 3 5 6v5c0 4.3 2.9 8.3 7 10 4.1-1.7 7-5.7 7-10V6l-7-3Z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="m9.5 12 1.6 1.6 3.5-3.5" />
              </svg>
            </div>
          ) : (
            <p className="text-sm font-semibold uppercase tracking-wide text-slate-500">
              Campus Lost &amp; Found
            </p>
          )}
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
            {signInLabel}
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            {guardLogin
              ? 'Sign in to manage the guard desk.'
              : 'Sign in to report and recover campus items.'}
          </p>
        </div>

        {guardLogin && (
          <div className="mt-7 rounded-lg border border-slate-200 bg-slate-50 p-3 text-left text-sm text-slate-600">
            <p className="font-medium text-slate-800">PICT Security &amp; Administration</p>
            <p className="mt-1">Demo account: guard@pict.edu &middot; pict123</p>
          </div>
        )}

        <form onSubmit={handleSubmit} className={`${guardLogin ? 'mt-7' : 'mt-11'} space-y-6`}>
          <FormInput
            id="email"
            label={guardLogin ? 'PICT guard email' : 'Email address'}
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={emailPlaceholder}
          />
          <FormInput
            id="password"
            label={guardLogin ? 'Guard password' : 'Password'}
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={guardLogin ? 'Enter your guard password' : 'Password'}
          />

          {error && <p className="text-sm text-red-600">{error}</p>}

          <Button
            type="submit"
            loading={submitting}
            className="mt-2 w-full py-3 text-base font-semibold"
          >
            {guardLogin ? 'Access Guard Desk' : 'Sign in'}
          </Button>
        </form>

        <div className="mt-7 space-y-1.5 text-center text-sm text-slate-500">
          {guardLogin ? (
            <p>
              Need student access?{' '}
              <Link to="/login" className="font-semibold text-slate-900 hover:underline">
                Student Sign In
              </Link>
            </p>
          ) : (
            <>
              <p>
                Are you a guard?{' '}
                <Link to="/login?mode=guard" className="font-semibold text-slate-900 hover:underline">
                  Guard Login
                </Link>
              </p>
              <p>
                Don't have an account?{' '}
                <Link to="/register" className="font-semibold text-slate-900 hover:underline">
                  Register here
                </Link>
              </p>
            </>
          )}
        </div>
        </div>
      </section>
    </main>
  );
};

export default Login;
