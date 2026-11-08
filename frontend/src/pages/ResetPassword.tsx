import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { resetPasswordRequest } from '../api/auth';
import { clearTokens } from '../api/tokenStore';
import Button from '../components/common/Button';
import FormInput from '../components/common/FormInput';
import { useAuth } from '../hooks/useAuth';
import { getErrorMessage } from '../utils/getErrorMessage';

const ResetPassword = () => {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const { setUser } = useAuth();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(token ? '' : 'This link is missing its token. Request a new one.');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      setMessage(await resetPasswordRequest({ token, password, confirmPassword }));
      // The server signed every session out; reflect that here too.
      clearTokens();
      setUser(null);
    } catch (err) {
      setError(getErrorMessage(err, 'Could not reset your password'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="min-h-[calc(100vh-73px)] bg-slate-50 px-6 py-16">
      <section className="mx-auto max-w-md rounded-lg border border-slate-200 bg-white p-8 shadow-sm">
        <h1 className="text-2xl font-semibold text-slate-950">Choose a new password</h1>
        {message ? (
          <>
            <p className="mt-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{message}.</p>
            <Link to="/login" className="mt-6 inline-block text-sm font-semibold text-slate-950 underline">Sign in</Link>
          </>
        ) : (
          <form onSubmit={(event) => void submit(event)} className="mt-6 space-y-4">
            <FormInput id="password" label="New password" type="password" required minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} />
            <FormInput id="confirmPassword" label="Confirm new password" type="password" required minLength={8} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} />
            {error && <p className="text-sm text-red-600">{error}</p>}
            <Button type="submit" loading={submitting} disabled={!token} className="w-full">Update password</Button>
            <p className="text-xs text-slate-500">Updating your password signs you out on every device.</p>
          </form>
        )}
        {!message && <Link to="/forgot-password" className="mt-6 inline-block text-sm font-semibold text-slate-950 underline">Request a new link</Link>}
      </section>
    </main>
  );
};

export default ResetPassword;
