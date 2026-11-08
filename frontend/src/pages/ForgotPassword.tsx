import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { forgotPasswordRequest } from '../api/auth';
import Button from '../components/common/Button';
import FormInput from '../components/common/FormInput';
import { getErrorMessage } from '../utils/getErrorMessage';

const ForgotPassword = () => {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      setMessage(await forgotPasswordRequest(email));
    } catch (err) {
      setError(getErrorMessage(err, 'Could not send the reset email'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="min-h-[calc(100vh-73px)] bg-slate-50 px-6 py-16">
      <section className="mx-auto max-w-md rounded-lg border border-slate-200 bg-white p-8 shadow-sm">
        <h1 className="text-2xl font-semibold text-slate-950">Reset your password</h1>
        <p className="mt-2 text-sm text-slate-600">Enter your account email and we'll send you a link to choose a new password.</p>
        {message ? (
          <p className="mt-6 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{message}.</p>
        ) : (
          <form onSubmit={(event) => void submit(event)} className="mt-6 space-y-4">
            <FormInput id="email" label="Email" type="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
            {error && <p className="text-sm text-red-600">{error}</p>}
            <Button type="submit" loading={submitting} className="w-full">Send reset link</Button>
          </form>
        )}
        <Link to="/login" className="mt-6 inline-block text-sm font-semibold text-slate-950 underline">Back to sign in</Link>
      </section>
    </main>
  );
};

export default ForgotPassword;
