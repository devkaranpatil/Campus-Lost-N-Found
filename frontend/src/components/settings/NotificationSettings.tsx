import { useEffect, useState } from 'react';
import { getAlertPreferencesRequest, updateAlertPreferencesRequest, type AlertPreference } from '../../api/auth';
import { useNotifications } from '../../hooks/useNotifications';
import { disablePush, enablePush, getPushSupport, isPushEnabledHere, type PushSupport } from '../../push/webPush';
import { getErrorMessage } from '../../utils/getErrorMessage';
import Button from '../common/Button';
import { IDLE, Setting, Status, SwitchRow } from './Setting';

const ALERT_LABELS: Record<string, string> = {
  REQUEST_UPDATE: 'Something changes on a request',
  MESSAGE_RECEIVED: 'New message in a verification chat',
  FINDER_RECEIPT: 'An item I handed in is logged',
  REVIEW_NEEDED: 'A case needs my decision',
  OVERSIGHT: 'Something unusual happens, such as a missing item',
};
const DESKTOP = {
  unsupported: 'This browser does not support desktop alerts.',
  denied: 'Desktop alerts are blocked for this site in your browser settings.',
  granted: 'On. They appear while Refound is open.',
  default: 'Show alerts outside the browser while Refound is open.',
};

const NotificationSettings = () => {
  const { desktopAlerts, enableDesktopAlerts } = useNotifications();
  const [prefs, setPrefs] = useState<AlertPreference[]>([]);
  const [prefsError, setPrefsError] = useState('');
  const [saving, setSaving] = useState(false);
  const [support, setSupport] = useState<PushSupport>('unsupported');
  const [pushOn, setPushOn] = useState(isPushEnabledHere());
  const [status, setStatus] = useState(IDLE);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getAlertPreferencesRequest().then(setPrefs).catch((err) => setPrefsError(getErrorMessage(err, 'Could not load alert settings')));
    void getPushSupport().then(setSupport);
  }, []);

  const togglePref = async (type: string, push: boolean) => {
    const before = prefs;
    setSaving(true); // One at a time: each save sends the whole set.
    setPrefsError('');
    setPrefs((current) => current.map((pref) => (pref.type === type ? { ...pref, push } : pref)));
    try {
      setPrefs(await updateAlertPreferencesRequest({ [type]: push }));
    } catch (err) {
      setPrefs(before);
      setPrefsError(getErrorMessage(err, 'Could not save that setting'));
    } finally {
      setSaving(false);
    }
  };
  const togglePush = async () => {
    setBusy(true);
    try {
      await (pushOn ? disablePush() : enablePush());
      setPushOn(!pushOn);
      setStatus({ text: pushOn ? 'Push alerts turned off on this device.' : 'Push alerts are on for this device.', error: false });
    } catch (err) {
      setStatus({ text: err instanceof Error ? err.message : 'Could not change push alerts', error: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Setting title="On this device">
        <div className="setting-row">
          <span>Desktop alerts<small>{DESKTOP[desktopAlerts]}</small></span>
          {desktopAlerts === 'default' && <Button type="button" variant="secondary" onClick={() => void enableDesktopAlerts()}>Turn on</Button>}
        </div>
        <div className="setting-row">
          <span>Push alerts<small>
            {support === 'unsupported' && 'This browser does not support push notifications.'}
            {support === 'unconfigured' && 'Push notifications are not set up on the server yet.'}
            {support === 'available' && (pushOn ? 'On, even when Refound is closed.' : 'Get alerts even when Refound is closed.')}
          </small></span>
          {support === 'available' && <Button type="button" variant="secondary" loading={busy} onClick={() => void togglePush()}>{pushOn ? 'Turn off' : 'Turn on'}</Button>}
        </div>
        <Status {...status} />
      </Setting>
      <Setting title="Push me when" note="Everything always appears under Alerts in the app. Once push alerts are set up, the ones you leave on also reach your devices.">
        {prefs.map((pref) => {
          const label = ALERT_LABELS[pref.type] ?? pref.type;
          return <SwitchRow key={pref.type} label={label} name={`Push: ${label}`} checked={pref.push} disabled={saving} onChange={(on) => void togglePref(pref.type, on)} />;
        })}
        <Status text={prefsError} error />
      </Setting>
    </>
  );
};

export default NotificationSettings;
