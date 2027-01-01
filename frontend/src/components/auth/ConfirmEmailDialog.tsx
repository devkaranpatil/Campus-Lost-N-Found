import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { confirmEmailCodeRequest, resendVerificationRequest } from '../../api/auth';
import { afterSignIn } from '../../custody/roles';
import { useAuth } from '../../hooks/useAuth';
import { getErrorMessage } from '../../utils/getErrorMessage';
import Button from '../common/Button';
import Popup from '../common/Popup';
import { IDLE, Status } from '../settings/Setting';
import CodeInput from './CodeInput';

interface ConfirmEmailDialogProps {
  email: string;
  from?: { pathname: string; search?: string };
  onClose: () => void;
  /** For a sign-in code, which is worded and sent differently. */
  note?: ReactNode;
  resend?: (email: string) => Promise<string>;
}

/** Asks for the code sent to an address, then signs the person in. */
const ConfirmEmailDialog = ({ email, from, onClose, note, resend = resendVerificationRequest }: ConfirmEmailDialogProps) => {
  const { user, setUser } = useAuth();
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [status, setStatus] = useState(IDLE);
  const [busy, setBusy] = useState<'' | 'confirm' | 'resend'>('');

  // Also covers someone who opens the emailed link in another tab: this one signs in with it.
  useEffect(() => {
    if (user) navigate(afterSignIn(user.role, from), { replace: true });
  }, [user, from, navigate]);

  const run = async (kind: 'confirm' | 'resend', step: () => Promise<string>) => {
    setBusy(kind);
    setStatus(IDLE);
    try {
      setStatus({ text: await step(), error: false });
    } catch (err) {
      setStatus({ text: getErrorMessage(err, 'That did not work. Please try again.'), error: true });
    } finally {
      setBusy('');
    }
  };

  const confirm = (event: FormEvent) => {
    event.preventDefault();
    void run('confirm', async () => {
      setUser(await confirmEmailCodeRequest(email, code));
      return '';
    });
  };

  return (
    <Popup title="Check your email" busy={busy !== ''} onClose={onClose}>
      <form onSubmit={confirm}>
        <p className="mt-2 mb-4 text-sm text-slate-600">{note ?? <>We sent a code to <strong>{email}</strong>. Type it here, or open the link in the email. It may be in your spam folder.</>}</p>
        <CodeInput value={code} onChange={setCode} />
        <Status {...status} />
        <Button type="submit" loading={busy === 'confirm'} disabled={busy !== ''} className="mt-5 w-full">Confirm</Button>
        <div className="mt-3 flex flex-wrap justify-between gap-2">
          <Button type="button" variant="quiet" loading={busy === 'resend'} disabled={busy !== ''} onClick={() => void run('resend', () => resend(email))}>Send a new code</Button>
          <Button type="button" variant="quiet" disabled={busy !== ''} onClick={onClose}>Close</Button>
        </div>
      </form>
    </Popup>
  );
};

export default ConfirmEmailDialog;
