import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import FormInput from '../components/common/FormInput';
import Button from '../components/common/Button';
import AuthStory from '../components/layout/AuthStory';
import SocialButtons from '../components/common/SocialButtons';
import ConfirmEmailDialog from '../components/auth/ConfirmEmailDialog';
import { canReceiveMail, suggestEmail } from '../utils/emailCheck';
import { getErrorMessage } from '../utils/getErrorMessage';

const Register = () => {
  const { register } = useAuth();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirming, setConfirming] = useState('');
  // The address we already asked about, so someone who meant it can go on.
  const [askedAbout, setAskedAbout] = useState('');
  const suggestion = askedAbout === email ? suggestEmail(email) : null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }
    if (suggestEmail(email) && askedAbout !== email) {
      setAskedAbout(email);
      return;
    }
    setSubmitting(true);
    try {
      if (!(await canReceiveMail(email))) {
        setError(`${email.split('@')[1]} can't receive email. Check the part after the @.`);
        return;
      }
      await register(name, email, password, confirmPassword);
      // Supabase emails a code and a link; either one confirms the address.
      setConfirming(email.trim());
    } catch (err) {
      setError(getErrorMessage(err, 'Registration failed'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="auth-page">
      <AuthStory title="Lost it? Start here." copy="Every found item goes to the guard desk, where the college checks who it belongs to." />

      <section className="auth-form-panel">
        <div className="auth-form-heading">
          <h2>Create your account</h2>
          <p>Use your PICT email to ask about lost items and keep receipts for items you hand in.</p>
        </div>

        <form onSubmit={handleSubmit} className="auth-form">
          <FormInput
            id="name"
            label="Full name"
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Your name"
          />
          <FormInput
            id="email"
            label="Email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@pict.edu"
          />
          {suggestion && (
            <p role="status" className="name-hint">
              Did you mean <button type="button" onClick={() => setEmail(suggestion)}>{suggestion}</button>? If your address is right, press the button below again.
            </p>
          )}
          <FormInput
            id="password"
            label="Password"
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="At least 8 characters"
          />
          <FormInput
            id="confirmPassword"
            label="Confirm password"
            type="password"
            required
            minLength={8}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Re-enter your password"
          />

          {error && <p className="text-sm text-red-600">{error}</p>}

          <Button type="submit" loading={submitting} className="w-full py-3 text-base">
            Create my account →
          </Button>
        </form>
        <SocialButtons />
        {confirming && <ConfirmEmailDialog email={confirming} onClose={() => setConfirming('')} />}

        <p className="auth-footer">
          Already have an account?{' '}
          <Link to="/login">
            Log in
          </Link>
          {' · '}
          <Link to="/privacy">How your data is used</Link>
        </p>
      </section>
    </main>
  );
};

export default Register;
