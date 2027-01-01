import { useState, type FormEvent } from 'react';
import { sendSignInCodeRequest } from '../../api/auth';
import { getErrorMessage } from '../../utils/getErrorMessage';
import Button from '../common/Button';
import FormInput from '../common/FormInput';
import Popup from '../common/Popup';
import { Status } from '../settings/Setting';
import ConfirmEmailDialog from './ConfirmEmailDialog';

interface SignInCodeDialogProps {
  initialEmail: string;
  from?: { pathname: string; search?: string };
  onClose: () => void;
}

/** Sign-in without a password: the address, then the code sent to it. */
const SignInCodeDialog = ({ initialEmail, from, onClose }: SignInCodeDialogProps) => {
  const [email, setEmail] = useState(initialEmail);
  const [sentTo, setSentTo] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const send = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      await sendSignInCodeRequest(email.trim());
      setSentTo(email.trim());
    } catch (err) {
      setError(getErrorMessage(err, 'Could not send the code'));
    } finally {
      setBusy(false);
    }
  };

  if (sentTo) {
    return (
      <ConfirmEmailDialog email={sentTo} from={from} onClose={onClose} resend={sendSignInCodeRequest}
        note={<>If <strong>{sentTo}</strong> has an account, a code is on its way. Type it here, or open the link in the email. It may be in your spam folder.</>} />
    );
  }
  return (
    <Popup title="Sign in with a code" busy={busy} onClose={onClose}>
      <form onSubmit={(event) => void send(event)}>
        <p className="mt-2 mb-4 text-sm text-slate-600">No password needed. Enter the email of your Refound account and we'll send you a code.</p>
        <FormInput id="code-email" label="Email address" type="email" autoComplete="email" autoFocus required value={email} onChange={(event) => setEmail(event.target.value)} />
        <Status text={error} error />
        <Button type="submit" loading={busy} className="mt-5 w-full">Send the code</Button>
        <div className="mt-3"><Button type="button" variant="quiet" disabled={busy} onClick={onClose}>Close</Button></div>
      </form>
    </Popup>
  );
};

export default SignInCodeDialog;
