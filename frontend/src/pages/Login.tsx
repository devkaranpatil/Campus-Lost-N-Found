import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import FormInput from '../components/common/FormInput';
import Button from '../components/common/Button';
import AuthStory from '../components/layout/AuthStory';
import { afterSignIn } from '../custody/roles';
import { getErrorMessage } from '../utils/getErrorMessage';
import { resendVerificationRequest } from '../api/auth';

// Demo accounts exist only on local databases, so they are named in dev builds only.
const demoAccounts = import.meta.env.DEV ? ['asha', 'guard', 'admin', 'principal'] : [];

/** One sign-in page for everyone; the account's role decides which screens open. */
const Login = () => {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const registeredEmail = searchParams.get('registered');
  const [resendStatus, setResendStatus] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const from = (location.state as { from?: { pathname: string; search?: string } } | null)?.from;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const loggedInUser = await login(email, password);
      navigate(afterSignIn(loggedInUser.role, from), { replace: true });
    } catch (err) {
      setError(getErrorMessage(err, 'Login failed'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="auth-page">
      <AuthStory title="Welcome back." copy="Found items are kept at the guard desk. Ask about yours, prove it is yours, and collect it with your college ID." />

      <section className="auth-form-panel">
        <div className="auth-form-heading">
          <h2>Sign in</h2>
          <p>Students, guards and college staff all sign in here.</p>
        </div>

        {demoAccounts.length > 0 && (
          <div className="auth-info">
            <b>Local demo accounts</b>
            <div>{demoAccounts.map((name) => <button key={name} type="button" onClick={() => { setEmail(`${name}@pict.edu`); setPassword('pict123'); }}>{name}</button>)}</div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="auth-form">
          <FormInput
            id="email"
            label="Email address"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@pict.edu"
          />
          <FormInput
            id="password"
            label="Password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
          />

          {registeredEmail && (
            <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
              <p><strong>Check your inbox.</strong> We sent a confirmation link to {registeredEmail}. Click it, then sign in here.</p>
              <button
                type="button"
                className="mt-2 text-xs font-semibold underline"
                onClick={() => {
                  resendVerificationRequest(registeredEmail)
                    .then(setResendStatus)
                    .catch((err) => setResendStatus(getErrorMessage(err, 'Could not resend - try again in a minute')));
                }}
              >
                Resend the link
              </button>
              {resendStatus && <span className="ml-2 text-xs">{resendStatus}</span>}
            </div>
          )}

          {error && <p className="text-sm text-red-600">{error}</p>}

          <Button
            type="submit"
            loading={submitting}
            className="w-full py-3 text-base"
          >
            Sign in
          </Button>
        </form>

        <div className="auth-footer">
          <p>
            <Link to="/forgot-password">Forgot your password?</Link>
          </p>
          <p>Don't have an account? <Link to="/register">Create one</Link></p>
        </div>
      </section>
    </main>
  );
};

export default Login;
