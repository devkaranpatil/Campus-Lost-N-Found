import { useEffect, useState, type FormEvent } from 'react';
import { deleteAccountRequest, downloadMyDataRequest, hasPasswordRequest } from '../../api/auth';
import type { User } from '../../types/user';
import { getErrorMessage } from '../../utils/getErrorMessage';
import Button from '../common/Button';
import FormInput from '../common/FormInput';
import { IDLE, Setting, Status } from './Setting';

const PrivacySettings = ({ user, onLeft }: { user: User; onLeft: () => void }) => {
  const [password, setPassword] = useState('');
  const [status, setStatus] = useState(IDLE);
  const [download, setDownload] = useState(IDLE);
  const [busy, setBusy] = useState('');
  const student = user.role === 'STUDENT';
  const [hasPassword, setHasPassword] = useState(true);
  useEffect(() => { void hasPasswordRequest().then(setHasPassword); }, []);

  const save = async () => {
    setBusy('download');
    setDownload(IDLE);
    try { await downloadMyDataRequest(); } catch (err) { setDownload({ text: getErrorMessage(err, 'Could not prepare your data'), error: true }); } finally { setBusy(''); }
  };
  const leave = async (event: FormEvent) => {
    event.preventDefault();
    if (!window.confirm('Leave Refound? Your open requests are withdrawn. This cannot be undone.')) return;
    setBusy('leave');
    try {
      await deleteAccountRequest(password);
      onLeft();
    } catch (err) {
      setStatus({ text: getErrorMessage(err, 'Could not delete your account'), error: true });
    } finally {
      setBusy('');
    }
  };

  return (
    <>
      <Setting title="Who can see what">
        <ul className="list-disc space-y-1.5 pl-5 text-slate-700">
          {student ? (
            <>
              <li>Admins and the principal can read your requests, answers, roll number and contact number.</li>
              <li>The guard sees your name and roll number only when you come to collect an item.</li>
              <li>Other students never see your requests.</li>
              <li>Your saved roll and contact number are visible only to you until you send a request.</li>
            </>
          ) : (
            <>
              <li>Your name appears next to everything you do in the college's permanent log.</li>
              <li>Opening a student's case is recorded under your name.</li>
              <li>Students see your name on messages you send them.</li>
            </>
          )}
        </ul>
      </Setting>
      <Setting title="Your data" note="Download a copy of what is stored about you: your account, requests, messages you sent, receipts and alerts.">
        <Button type="button" variant="secondary" loading={busy === 'download'} onClick={() => void save()}>Download my data</Button>
        <Status {...download} />
      </Setting>
      {student && (
        <Setting title="Delete account" note="Your profile and sign-in are removed, including your email address. You can do this once 7 days have passed since your last request. The college keeps its record of requests, decisions and handovers. This cannot be undone.">
          <form onSubmit={(event) => void leave(event)} className="flex flex-wrap items-end gap-3">
            <div className="min-w-0 flex-1 basis-60"><FormInput id="deletePassword" label={hasPassword ? 'Confirm with your password' : 'Type DELETE to confirm'} type={hasPassword ? 'password' : 'text'} required autoComplete={hasPassword ? 'current-password' : 'off'} value={password} onChange={(event) => setPassword(event.target.value)} /></div>
            <Button type="submit" variant="secondary" loading={busy === 'leave'} className="border-red-200 text-red-700">Delete my account</Button>
          </form>
          <Status {...status} />
        </Setting>
      )}
    </>
  );
};

export default PrivacySettings;
