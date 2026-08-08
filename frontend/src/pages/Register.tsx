/**
 * Frontend page component rendered by the application router.
 *
 * File: frontend/src/pages/Register.tsx
 */

import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import FormInput from '../components/common/FormInput';
import Button from '../components/common/Button';
import Logo from '../components/common/Logo';
import Icon from '../components/common/Icon';
import { getErrorMessage } from '../utils/getErrorMessage';

const Register = () => {
  const { register } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }
    setSubmitting(true);
    try {
      await register(name, email, password, confirmPassword);
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(getErrorMessage(err, 'Registration failed'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="auth-page">
      <section className="auth-story">
        <Link to="/" className="auth-brand"><Logo size={20} className="auth-brand-mark" /><b>Campus<span>Find</span></b></Link>
        <p className="auth-eyebrow">PICT LOST &amp; FOUND</p>
        <h1>One campus.<br /><em>More returns.</em></h1>
        <p className="auth-copy">Join a trusted community that helps every lost item find its way home.</p>
        <div className="auth-trust"><Icon name="shield" size={15} /><span>Built for PICT students, staff, and campus security.</span></div>
      </section>

      <section className="auth-form-panel">
        <div className="auth-tabs">
          <Link to="/login">Student sign in</Link>
          <Link to="/login?mode=guard">Guard login</Link>
          <Link to="/register" className="auth-tab--active">Create account</Link>
        </div>
        <div className="auth-form-heading">
          <h2>Join your campus</h2>
          <p>Use your PICT email to start reporting and tracking items.</p>
        </div>

        <form onSubmit={handleSubmit} className="auth-form">
          <FormInput
            id="name"
            label="Full name"
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Karan Patil"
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

        <p className="auth-footer">
          Already have an account?{' '}
          <Link to="/login">
            Log in
          </Link>
        </p>
      </section>
    </main>
  );
};

export default Register;
