import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { forgotPasswordRequest, startPasswordReset } from '../../api/auth';
import { afterSignIn } from '../../custody/roles';
import { useAuth } from '../../hooks/useAuth';
import { getErrorMessage } from '../../utils/getErrorMessage';
import Button from '../common/Button';
import FormInput from '../common/FormInput';
import Popup from '../common/Popup';
import { IDLE, Status } from '../settings/Setting';
import CodeInput from './CodeInput';

interface ResetPasswordDialogProps {
  initialEmail: string;
  from?: { pathname: string; search?: string };
  onClose: () => void;
}

/** Forgotten password: the address, then the emailed code with a new password, then signed in. */
const ResetPasswordDialog = ({ initialEmail, from, onClose }: ResetPasswordDialogProps) => {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState(initialEmail);
  const [reset, setReset] = useState<{ finish: ReturnType<typeof startPasswordReset> } | null>(null);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [status, setStatus] = useState(IDLE);
  const [busy, setBusy] = useState(false);

  const run = async (step: () => Promise<string>) => {
    setBusy(true);
    setStatus(IDLE);
    try {
      setStatus({ text: await step(), error: false });
    } catch (err) {
      setStatus({ text: getErrorMessage(err, 'That did not work. Please try again.'), error: true });
    } finally {
      setBusy(false);
    }
  };

  const sendCode = async () => {
    const answer = await forgotPasswordRequest(email.trim());
    setReset({ finish: startPasswordReset(email.trim()) });
    setCode('');
    return `${answer}.`;
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      if (!reset) return sendCode();
      await reset.finish({ code, password, confirmPassword });
      const user = await login(email.trim(), password);
      navigate(afterSignIn(user.role, from), { replace: true });
      return '';
    });
  };

  return (
    <Popup title="Reset your password" busy={busy} onClose={onClose}>
      <form onSubmit={submit}>
        <p className="mt-2 mb-4 text-sm text-slate-600">
          {reset ? 'Type the code from the email and choose a new password, or open the link in the email. This signs you out on every other device.' : "Enter your account email and we'll send you a code."}
        </p>
        {reset ? (
          <div className="space-y-4">
            <CodeInput value={code} onChange={setCode} />
            <FormInput id="reset-password" label="New password" type="password" autoComplete="new-password" required minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} />
            <FormInput id="reset-confirm" label="Confirm new password" type="password" autoComplete="new-password" required minLength={8} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} />
          </div>
        ) : (
          <FormInput id="reset-email" label="Email" type="email" autoComplete="email" autoFocus required value={email} onChange={(event) => setEmail(event.target.value)} />
        )}
        <Status {...status} />
        <Button type="submit" loading={busy} className="mt-5 w-full">{reset ? 'Save and sign in' : 'Send the code'}</Button>
        <div className="mt-3 flex flex-wrap justify-between gap-2">
          {reset && <Button type="button" variant="quiet" disabled={busy} onClick={() => void run(sendCode)}>Send a new code</Button>}
          <Button type="button" variant="quiet" disabled={busy} onClick={onClose}>Close</Button>
        </div>
      </form>
    </Popup>
  );
};

export default ResetPasswordDialog;
