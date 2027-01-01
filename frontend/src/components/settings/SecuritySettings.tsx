import { useEffect, useState, type FormEvent } from 'react';
import { changePasswordRequest, hasPasswordRequest } from '../../api/auth';
import { getAccountDates, signOutOtherDevices } from '../../api/settings';
import { formatDateTime } from '../../custody/format';
import { useLoad } from '../../hooks/useLoad';
import type { User } from '../../types/user';
import { getErrorMessage } from '../../utils/getErrorMessage';
import Button from '../common/Button';
import FormInput from '../common/FormInput';
import { IDLE, Setting, Status } from './Setting';

const EMPTY = { currentPassword: '', password: '', confirmPassword: '' };

const SecuritySettings = ({ setUser }: { setUser: (user: User) => void }) => {
  const [passwords, setPasswords] = useState(EMPTY);
  const [status, setStatus] = useState(IDLE);
  const [devices, setDevices] = useState(IDLE);
  const [busy, setBusy] = useState('');
  const { data: dates } = useLoad(getAccountDates);
  const [hasPassword, setHasPassword] = useState(true);
  useEffect(() => { void hasPasswordRequest().then(setHasPassword); }, []);
  const set = (field: keyof typeof EMPTY) => (event: { target: { value: string } }) => setPasswords((current) => ({ ...current, [field]: event.target.value }));

  const changePassword = async (event: FormEvent) => {
    event.preventDefault();
    setBusy('password');
    try {
      setUser(await changePasswordRequest(passwords));
      setPasswords(EMPTY);
      setHasPassword(true);
      setStatus({ text: `Password ${hasPassword ? 'changed' : 'set'}. Other devices have been signed out.`, error: false });
    } catch (err) {
      setStatus({ text: getErrorMessage(err, 'Could not change your password'), error: true });
    } finally {
      setBusy('');
    }
  };
  const signOutOthers = async () => {
    setBusy('devices');
    try {
      await signOutOtherDevices();
      setDevices({ text: 'Your other devices have been signed out.', error: false });
    } catch (err) {
      setDevices({ text: getErrorMessage(err, 'Could not sign out your other devices'), error: true });
    } finally {
      setBusy('');
    }
  };

  return (
    <>
      <Setting title="Password" note={hasPassword ? 'At least 8 characters. Changing it signs you out on your other devices.' : 'You sign in with Google, Facebook or Apple. Set a password to sign in with your email as well.'}>
        <form onSubmit={(event) => void changePassword(event)} className="grid max-w-md gap-4">
          {hasPassword && <FormInput id="currentPassword" label="Current password" type="password" required autoComplete="current-password" value={passwords.currentPassword} onChange={set('currentPassword')} />}
          <FormInput id="newPassword" label="New password" type="password" required minLength={8} autoComplete="new-password" value={passwords.password} onChange={set('password')} />
          <FormInput id="confirmNewPassword" label="Confirm new password" type="password" required minLength={8} autoComplete="new-password" value={passwords.confirmPassword} onChange={set('confirmPassword')} />
          <div><Button type="submit" loading={busy === 'password'}>{hasPassword ? 'Change password' : 'Set password'}</Button></div>
        </form>
        <Status {...status} />
      </Setting>
      <Setting title="Other devices" note={<>Signed in on a lab computer and forgot? Sign out everywhere except here.{dates?.lastSignIn && ` Your last sign-in was ${formatDateTime(dates.lastSignIn)}.`}</>}>
        <Button type="button" variant="secondary" loading={busy === 'devices'} onClick={() => void signOutOthers()}>Sign out other devices</Button>
        <Status {...devices} />
      </Setting>
    </>
  );
};

export default SecuritySettings;
