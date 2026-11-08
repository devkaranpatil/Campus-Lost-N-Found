import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import FormInput from '../components/common/FormInput';
import Button from '../components/common/Button';
import Logo from '../components/common/Logo';
import Icon from '../components/common/Icon';
import { getErrorMessage } from '../utils/getErrorMessage';
import { resendVerificationRequest } from '../api/auth';

// The demo guard account only exists on development backends, so its
// credentials are prefilled in dev builds only and never shipped to production.
const demoGuard = import.meta.env.DEV ? { email: 'guard@pict.edu', password: 'pict123' } : null;

const Login = () => {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  const guardLogin = searchParams.get('mode') === 'guard';
  const registeredEmail = searchParams.get('registered');
  const [resendStatus, setResendStatus] = useState('');
  const [email, setEmail] = useState(guardLogin ? demoGuard?.email ?? '' : '');
  const [password, setPassword] = useState(guardLogin ? demoGuard?.password ?? '' : '');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const from = (location.state as { from?: Location })?.from?.pathname;
  const signInLabel = guardLogin ? 'Guard Sign In' : 'Student Sign In';
  const emailPlaceholder = guardLogin ? 'guard@pict.edu' : 'student@pict.edu';

  useEffect(() => {
    if (guardLogin) {
      setEmail(demoGuard?.email ?? '');
      setPassword(demoGuard?.password ?? '');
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
      // Guards land on the guard desk whichever tab they used to sign in.
      const destination = from || (loggedInUser.role === 'ADMIN' ? '/admin' : '/dashboard');
      navigate(destination, { replace: true });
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
        <p className="auth-copy">A secure community space for students to report, recover, and return belongings across campus.</p>
        <div className="auth-trust"><Icon name="shield" size={15} /><span>Built for PICT students, staff, and campus security.</span></div>
      </section>

      <section className="auth-form-panel">
        <div className="auth-tabs">
          <Link to="/login" className={!guardLogin ? 'auth-tab--active' : ''}>Student sign in</Link>
          <Link to="/login?mode=guard" className={guardLogin ? 'auth-tab--active' : ''}>Guard login</Link>
          <Link to="/register">Create account</Link>
        </div>
        <div className="auth-form-heading">
          <h2>{signInLabel}</h2>
          <p>{guardLogin ? 'Use your authorised PICT guard credentials.' : 'Use your verified university email to continue.'}</p>
        </div>

        {guardLogin && <div className="auth-info"><b>PICT Security &amp; Administration</b>{demoGuard ? <span>Demo access: {demoGuard.email} / {demoGuard.password}</span> : <span>Sign in with your guard account.</span>}</div>}

        <form onSubmit={handleSubmit} className="auth-form">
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

          {registeredEmail && !guardLogin && (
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
            {guardLogin ? 'Access Guard Desk' : 'Sign in'}
          </Button>
        </form>

        <div className="auth-footer">
          <p>
            <Link to="/forgot-password">Forgot your password?</Link>
          </p>
          {guardLogin ? (
            <p>
              Need student access?{' '}
              <Link to="/login">
                Student Sign In
              </Link>
            </p>
          ) : (
            <>
              <p>
                Are you a guard?{' '}
                <Link to="/login?mode=guard">
                  Guard Login
                </Link>
              </p>
              <p>
                Don't have an account?{' '}
                <Link to="/register">
                  Register here
                </Link>
              </p>
            </>
          )}
        </div>
      </section>
    </main>
  );
};

export default Login;
