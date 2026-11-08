import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  changePasswordRequest,
  deleteAccountRequest,
  downloadMyDataRequest,
  getAlertPreferencesRequest,
  resendVerificationRequest,
  updateAlertPreferencesRequest,
  updateProfileRequest,
  type AlertPreference,
} from '../api/auth';
import Button from '../components/common/Button';
import FormInput from '../components/common/FormInput';
import { useAuth } from '../hooks/useAuth';
import { disablePush, enablePush, getPushSupport, isPushEnabledHere, type PushSupport } from '../push/webPush';
import { getErrorMessage } from '../utils/getErrorMessage';

const ALERT_LABELS: Record<string, string> = {
  MATCH_FOUND: 'Possible match for my lost item',
  CLAIM_RECEIVED: 'Someone claims my report',
  CLAIM_ACCEPTED: 'My claim is accepted',
  CLAIM_REJECTED: 'My claim is not accepted',
  MESSAGE_RECEIVED: 'New message in a claim conversation',
  ITEM_AT_DESK: 'My item reaches the guard desk',
  ITEM_RETURNED: 'A handover is completed',
  REPORT_EXPIRING: 'My report is about to be archived',
  REPORT_ARCHIVED: 'My report was archived',
};

const Section = ({ title, description, children }: { title: string; description?: string; children: ReactNode }) => (
  <section className="mt-6 rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
    <h2 className="text-lg font-semibold text-slate-950">{title}</h2>
    {description && <p className="mt-1 text-sm text-slate-600">{description}</p>}
    <div className="mt-4">{children}</div>
  </section>
);

const Status = ({ text, error }: { text: string; error?: boolean }) =>
  text ? <p className={`mt-3 text-sm ${error ? 'text-red-600' : 'text-emerald-700'}`}>{text}</p> : null;

const Account = () => {
  const { user, setUser } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState(user?.name || '');
  const [profileStatus, setProfileStatus] = useState({ text: '', error: false });
  const [savingName, setSavingName] = useState(false);

  const [verifyStatus, setVerifyStatus] = useState('');
  const [sendingVerify, setSendingVerify] = useState(false);

  const [passwords, setPasswords] = useState({ currentPassword: '', password: '', confirmPassword: '' });
  const [passwordStatus, setPasswordStatus] = useState({ text: '', error: false });
  const [savingPassword, setSavingPassword] = useState(false);

  const [prefs, setPrefs] = useState<AlertPreference[]>([]);
  const [prefsError, setPrefsError] = useState('');
  const [pushSupport, setPushSupport] = useState<PushSupport>('unsupported');
  const [pushOn, setPushOn] = useState(isPushEnabledHere());
  const [pushStatus, setPushStatus] = useState({ text: '', error: false });
  const [pushBusy, setPushBusy] = useState(false);

  const [deletePassword, setDeletePassword] = useState('');
  const [deleteStatus, setDeleteStatus] = useState('');
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    getAlertPreferencesRequest().then(setPrefs).catch((err) => setPrefsError(getErrorMessage(err, 'Could not load alert settings')));
    void getPushSupport().then(setPushSupport);
  }, []);

  const saveName = async (event: FormEvent) => {
    event.preventDefault();
    setSavingName(true);
    try {
      setUser(await updateProfileRequest(name));
      setProfileStatus({ text: 'Name updated.', error: false });
    } catch (err) {
      setProfileStatus({ text: getErrorMessage(err, 'Could not update your name'), error: true });
    } finally {
      setSavingName(false);
    }
  };

  const resend = async () => {
    setSendingVerify(true);
    try {
      setVerifyStatus(await resendVerificationRequest());
    } catch (err) {
      setVerifyStatus(getErrorMessage(err, 'Could not send the email'));
    } finally {
      setSendingVerify(false);
    }
  };

  const changePassword = async (event: FormEvent) => {
    event.preventDefault();
    setSavingPassword(true);
    try {
      setUser(await changePasswordRequest(passwords));
      setPasswords({ currentPassword: '', password: '', confirmPassword: '' });
      setPasswordStatus({ text: 'Password changed. Other devices have been signed out.', error: false });
    } catch (err) {
      setPasswordStatus({ text: getErrorMessage(err, 'Could not change your password'), error: true });
    } finally {
      setSavingPassword(false);
    }
  };

  const togglePref = async (type: string, channel: 'email' | 'push', value: boolean) => {
    setPrefs((current) => current.map((pref) => (pref.type === type ? { ...pref, [channel]: value } : pref)));
    try {
      setPrefs(await updateAlertPreferencesRequest({ [channel]: { [type]: value } }));
    } catch (err) {
      setPrefsError(getErrorMessage(err, 'Could not save that setting'));
    }
  };

  const togglePush = async () => {
    setPushBusy(true);
    setPushStatus({ text: '', error: false });
    try {
      if (pushOn) {
        await disablePush();
        setPushOn(false);
        setPushStatus({ text: 'Push alerts turned off on this device.', error: false });
      } else {
        await enablePush();
        setPushOn(true);
        setPushStatus({ text: 'Push alerts are on for this device.', error: false });
      }
    } catch (err) {
      setPushStatus({ text: err instanceof Error ? err.message : 'Could not change push alerts', error: true });
    } finally {
      setPushBusy(false);
    }
  };

  const deleteAccount = async (event: FormEvent) => {
    event.preventDefault();
    if (!window.confirm('Delete your account permanently? Your reports are removed and your claims are anonymised. This cannot be undone.')) return;
    setDeleting(true);
    try {
      await deleteAccountRequest(deletePassword);
      setUser(null);
      navigate('/', { replace: true });
    } catch (err) {
      setDeleteStatus(getErrorMessage(err, 'Could not delete your account'));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <main className="min-h-[calc(100vh-73px)] bg-slate-50">
      <section className="mx-auto max-w-3xl px-6 py-10">
        <p className="text-sm font-semibold uppercase tracking-wide text-slate-500">Account</p>
        <h1 className="mt-2 text-3xl font-semibold text-slate-950">Your settings</h1>
        <p className="mt-2 text-sm text-slate-600">
          {user?.role === 'ADMIN' ? 'Guard / admin account' : 'Student account'} · {user?.email}
        </p>

        <Section title="Profile">
          <form onSubmit={(event) => void saveName(event)} className="flex flex-wrap items-end gap-3">
            <div className="min-w-0 flex-1">
              <FormInput id="name" label="Name" required minLength={2} maxLength={60} value={name} onChange={(event) => setName(event.target.value)} />
            </div>
            <Button type="submit" loading={savingName} disabled={name.trim() === user?.name}>Save name</Button>
          </form>
          <Status {...profileStatus} />
          <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4 text-sm">
            <span className="text-slate-500">Email</span>
            <span className="font-medium text-slate-900">{user?.email}</span>
            <span className={user?.emailVerified ? 'text-emerald-700' : 'text-amber-700'}>
              {user?.emailVerified ? 'Verified' : 'Not verified yet - you can browse, but posting needs a confirmed email'}
            </span>
            {!user?.emailVerified && (
              <Button type="button" variant="secondary" loading={sendingVerify} onClick={() => void resend()} className="ml-auto">Resend link</Button>
            )}
          </div>
          {verifyStatus && <p className="mt-2 text-xs text-slate-500">{verifyStatus}</p>}
        </Section>

        <Section title="Password" description="Changing it signs you out on your other devices.">
          <form onSubmit={(event) => void changePassword(event)} className="grid gap-4 sm:grid-cols-3">
            <FormInput id="currentPassword" label="Current password" type="password" required autoComplete="current-password" value={passwords.currentPassword} onChange={(event) => setPasswords((current) => ({ ...current, currentPassword: event.target.value }))} />
            <FormInput id="newPassword" label="New password" type="password" required minLength={8} autoComplete="new-password" value={passwords.password} onChange={(event) => setPasswords((current) => ({ ...current, password: event.target.value }))} />
            <FormInput id="confirmNewPassword" label="Confirm new password" type="password" required minLength={8} autoComplete="new-password" value={passwords.confirmPassword} onChange={(event) => setPasswords((current) => ({ ...current, confirmPassword: event.target.value }))} />
            <div className="sm:col-span-3"><Button type="submit" loading={savingPassword}>Change password</Button></div>
          </form>
          <Status {...passwordStatus} />
        </Section>

        <Section title="Alerts" description="Every alert always appears under Alerts in the app. Choose which ones also reach your inbox or this device.">
          <div className="flex flex-wrap items-center gap-3 rounded-lg bg-slate-50 p-3 text-sm">
            <span className="min-w-0 flex-1 text-slate-700">
              {pushSupport === 'unsupported' && 'This browser does not support push notifications.'}
              {pushSupport === 'unconfigured' && 'Push notifications are not set up on the server yet.'}
              {pushSupport === 'available' && (pushOn ? 'Push alerts are on for this device, even when CampusFind is closed.' : 'Get alerts on this device even when CampusFind is closed.')}
            </span>
            {pushSupport === 'available' && (
              <Button type="button" variant="secondary" loading={pushBusy} onClick={() => void togglePush()}>
                {pushOn ? 'Turn off on this device' : 'Turn on push alerts'}
              </Button>
            )}
          </div>
          <Status {...pushStatus} />
          {prefsError && <p className="mt-3 text-sm text-red-600">{prefsError}</p>}
          <table className="mt-4 w-full text-sm">
            <thead className="text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr><th className="py-2">When…</th><th className="w-20 py-2 text-center">Email</th><th className="w-20 py-2 text-center">Push</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {prefs.map((pref) => (
                <tr key={pref.type}>
                  <td className="py-2 text-slate-800">{ALERT_LABELS[pref.type] || pref.type}</td>
                  <td className="py-2 text-center">
                    {pref.emailAvailable ? (
                      <input type="checkbox" aria-label={`Email: ${ALERT_LABELS[pref.type] || pref.type}`} checked={pref.email} onChange={(event) => void togglePref(pref.type, 'email', event.target.checked)} />
                    ) : (
                      <span className="text-xs text-slate-400" title="Not emailed">—</span>
                    )}
                  </td>
                  <td className="py-2 text-center">
                    <input type="checkbox" aria-label={`Push: ${ALERT_LABELS[pref.type] || pref.type}`} checked={pref.push} onChange={(event) => void togglePref(pref.type, 'push', event.target.checked)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>

        <Section title="Your data" description="Download a copy of everything stored about you: your account, reports, claims, messages you sent and alerts.">
          <Button type="button" variant="secondary" onClick={() => void downloadMyDataRequest()}>Download my data</Button>
        </Section>

        <section className="mt-6 rounded-lg border border-red-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-red-700">Delete account</h2>
          <p className="mt-1 text-sm text-slate-600">Your reports are removed, pending claims withdrawn, and your name and contact details removed from past claims. This cannot be undone.</p>
          <form onSubmit={(event) => void deleteAccount(event)} className="mt-4 flex flex-wrap items-end gap-3">
            <div className="min-w-0 flex-1">
              <FormInput id="deletePassword" label="Confirm with your password" type="password" required autoComplete="current-password" value={deletePassword} onChange={(event) => setDeletePassword(event.target.value)} />
            </div>
            <Button type="submit" variant="secondary" loading={deleting} className="border-red-200 text-red-700 hover:bg-red-50">Delete my account</Button>
          </form>
          {deleteStatus && <p className="mt-3 text-sm text-red-600">{deleteStatus}</p>}
        </section>
      </section>
    </main>
  );
};

export default Account;
