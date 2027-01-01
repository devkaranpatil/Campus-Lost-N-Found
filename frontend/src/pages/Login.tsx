import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import FormInput from '../components/common/FormInput';
import Button from '../components/common/Button';
import AuthStory from '../components/layout/AuthStory';
import { afterSignIn } from '../custody/roles';
import { getErrorMessage } from '../utils/getErrorMessage';
import { UnconfirmedEmailError } from '../api/auth';
import ConfirmEmailDialog from '../components/auth/ConfirmEmailDialog';
import ResetPasswordDialog from '../components/auth/ResetPasswordDialog';
import SignInCodeDialog from '../components/auth/SignInCodeDialog';
import SocialButtons from '../components/common/SocialButtons';

// Demo accounts exist only on local databases, so they are named in dev builds only.
const demoAccounts = import.meta.env.DEV ? ['asha', 'guard', 'admin', 'principal'] : [];

/** One sign-in page for everyone; the account's role decides which screens open. */
const Login = () => {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  // /login?reset opens the popup at once; the old reset address and the footer lead here.
  const [searchParams, setSearchParams] = useSearchParams();
  const resetting = searchParams.has('reset');
  const showReset = (open: boolean) => setSearchParams(open ? { reset: '' } : {}, { replace: true, state: location.state });
  const [unconfirmed, setUnconfirmed] = useState('');
  const [byCode, setByCode] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const from = (location.state as { from?: { pathname: string; search?: string } } | null)?.from;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setUnconfirmed('');
    setSubmitting(true);
    try {
      const loggedInUser = await login(email, password);
      navigate(afterSignIn(loggedInUser.role, from), { replace: true });
    } catch (err) {
      setError(getErrorMessage(err, 'Login failed'));
      if (err instanceof UnconfirmedEmailError) setUnconfirmed(email.trim());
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

          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}

          <Button
            type="submit"
            loading={submitting}
            className="w-full py-3 text-base"
          >
            Sign in
          </Button>
        </form>
        <SocialButtons from={from} onEmailCode={() => setByCode(true)} />
        {byCode && <SignInCodeDialog initialEmail={email} from={from} onClose={() => setByCode(false)} />}
        {unconfirmed && <ConfirmEmailDialog email={unconfirmed} from={from} onClose={() => setUnconfirmed('')} />}
        {resetting && <ResetPasswordDialog initialEmail={email} from={from} onClose={() => showReset(false)} />}

        <div className="auth-footer">
          <p>
            <button type="button" onClick={() => showReset(true)}>Forgot your password?</button>
          </p>
          <p>Don't have an account? <Link to="/register">Create one</Link></p>
        </div>
      </section>
    </main>
  );
};

export default Login;
