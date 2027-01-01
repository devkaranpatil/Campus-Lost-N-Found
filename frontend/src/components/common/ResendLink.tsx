import { useState, type FormEvent } from 'react';
import { resendVerificationRequest } from '../../api/auth';
import { getErrorMessage } from '../../utils/getErrorMessage';
import { IDLE, Status } from '../settings/Setting';
import Button from './Button';
import FormInput from './FormInput';

/** Sends a new confirmation email, for someone who opened a link that no longer works. */
const ResendLink = () => {
  const [typed, setTyped] = useState('');
  const [status, setStatus] = useState(IDLE);
  const [busy, setBusy] = useState(false);

  const send = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      setStatus({ text: await resendVerificationRequest(typed.trim()), error: false });
    } catch (err) {
      setStatus({ text: getErrorMessage(err, 'Could not send a new link. Try again in a minute.'), error: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(event) => void send(event)} className="mt-6 space-y-4">
      <FormInput id="resend-email" label="Email" type="email" autoComplete="email" required value={typed} onChange={(event) => setTyped(event.target.value)} />
      <Button type="submit" loading={busy}>Send a new link</Button>
      <Status {...status} />
    </form>
  );
};

export default ResendLink;
