import { useEffect, useState, type FormEvent } from 'react';
import { updateProfileRequest } from '../../api/auth';
import { getAccountDates, getSavedContact, saveContact } from '../../api/settings';
import { formatDate } from '../../custody/format';
import { roleLabel } from '../../custody/roles';
import { useLoad } from '../../hooks/useLoad';
import type { User } from '../../types/user';
import { getErrorMessage } from '../../utils/getErrorMessage';
import Button from '../common/Button';
import FormInput from '../common/FormInput';
import { initialsOf } from '../layout/UserMenu';
import { IDLE, Setting, Status } from './Setting';

const ContactForm = ({ userId }: { userId: string }) => {
  const { data, error } = useLoad(getSavedContact);
  const [contact, setContact] = useState({ roll_number: '', contact_number: '' });
  const [status, setStatus] = useState(IDLE);
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (data) setContact(data); }, [data]);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      await saveContact(userId, contact);
      setStatus({ text: 'Details saved.', error: false });
    } catch (err) {
      setStatus({ text: getErrorMessage(err, 'Could not save your details'), error: true });
    } finally {
      setSaving(false);
    }
  };
  return (
    <form onSubmit={(event) => void save(event)}>
      <div className="form-grid form-grid--two">
        <FormInput id="saved-roll" label="Roll number" maxLength={40} disabled={!data} value={contact.roll_number} onChange={(event) => setContact((current) => ({ ...current, roll_number: event.target.value }))} />
        <FormInput id="saved-contact" label="Contact number" type="tel" autoComplete="tel" maxLength={40} disabled={!data} value={contact.contact_number} onChange={(event) => setContact((current) => ({ ...current, contact_number: event.target.value }))} />
      </div>
      <Button type="submit" className="mt-4" loading={saving} disabled={!data}>Save details</Button>
      <Status {...(error ? { text: error, error: true } : status)} />
    </form>
  );
};

const ProfileSettings = ({ user, setUser }: { user: User; setUser: (user: User) => void }) => {
  const nameLocked = user.role === 'GUARD' || user.role === 'ADMIN';
  const [name, setName] = useState(user.name);
  const [status, setStatus] = useState(IDLE);
  const [saving, setSaving] = useState(false);
  const { data: dates } = useLoad(getAccountDates);

  const saveName = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      setUser(await updateProfileRequest(name));
      setStatus({ text: 'Name updated.', error: false });
    } catch (err) {
      setStatus({ text: getErrorMessage(err, 'Could not update your name'), error: true });
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <section className="setting flex flex-wrap items-center gap-4">
        <span className="avatar avatar--large" aria-hidden="true">{initialsOf(user.name)}</span>
        <div className="min-w-0">
          <strong className="block break-words text-lg">{user.name}</strong>
          <span className="block break-all text-slate-600">{user.email}</span>
          <span className="text-sm text-slate-600">{roleLabel(user.role)}{dates?.joined && `, joined ${formatDate(dates.joined)}`}</span>
        </div>
      </section>
      <Setting title="Name" note={nameLocked ? "Your name appears in the college's log, so only the principal can change it." : 'Shown to the college on your requests and messages.'}>
        <form onSubmit={(event) => void saveName(event)} className="flex flex-wrap items-end gap-3">
          <div className="min-w-0 flex-1 basis-60"><FormInput id="name" label="Full name" required minLength={2} maxLength={60} disabled={nameLocked} value={name} onChange={(event) => setName(event.target.value)} /></div>
          <Button type="submit" loading={saving} disabled={nameLocked || name.trim() === user.name}>Save name</Button>
        </form>
        <Status {...status} />
      </Setting>
      {user.role === 'STUDENT' && (
        <Setting title="Details for new requests" note="Saved here, they fill themselves in when you ask about an item. Only you can see them until you send a request.">
          <ContactForm userId={user.id} />
        </Setting>
      )}
      <Setting title="Email" note="You sign in with this address and it can't be changed here."><p className="m-0 font-medium">{user.email} <span className="ml-2 text-sm text-emerald-700">Confirmed</span></p></Setting>
    </>
  );
};

export default ProfileSettings;
