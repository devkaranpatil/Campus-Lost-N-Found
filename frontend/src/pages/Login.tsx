import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import FormInput from '../components/common/FormInput';
import Button from '../components/common/Button';
import Logo from '../components/common/Logo';
import Icon from '../components/common/Icon';
import { afterSignIn } from '../custody/roles';
import { getErrorMessage } from '../utils/getErrorMessage';
import { resendVerificationRequest } from '../api/auth';

// Demo staff accounts exist only on local databases, so they are named in dev builds only.
const demoStaff = import.meta.env.DEV ? ['guard@pict.edu', 'admin@pict.edu', 'principal@pict.edu'] : [];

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
      <section className="auth-story">
        <Link to="/" className="auth-brand"><Logo size={20} className="auth-brand-mark" /><b>Campus<span>Find</span></b></Link>
        <p className="auth-eyebrow">PICT LOST &amp; FOUND</p>
        <h1>Find what matters.<br /><em>Return what counts.</em></h1>
        <p className="auth-copy">Found items are kept at the guard desk. Ask about yours, prove it is yours, and collect it with your college ID.</p>
        <div className="auth-trust"><Icon name="shield" size={15} /><span>Built for PICT students, staff, and campus security.</span></div>
      </section>

      <section className="auth-form-panel">
        <div className="auth-tabs">
          <Link to="/login" className="auth-tab--active">Sign in</Link>
          <Link to="/register">Create account</Link>
        </div>
        <div className="auth-form-heading">
          <h2>Sign in</h2>
          <p>Students, guards and college staff all sign in here.</p>
        </div>

        {demoStaff.length > 0 && <div className="auth-info"><b>Local demo accounts</b><span>{demoStaff.join(', ')} (password pict123)</span></div>}

        <form onSubmit={handleSubmit} className="auth-form">
          <FormInput
            id="email"
            label="Email address"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@pict.edu"
          />
          <FormInput
            id="password"
            label="Password"
            type="password"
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
          <p>Don't have an account? <Link to="/register">Register here</Link></p>
        </div>
      </section>
    </main>
  );
};

export default Login;
