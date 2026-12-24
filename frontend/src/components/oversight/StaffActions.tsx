import { useState } from 'react';
import { renameStaff, setRole } from '../../api/oversight';
import { roleLabel } from '../../custody/roles';
import type { Person } from '../../types/custody';
import type { UserRole } from '../../types/user';
import Button from '../common/Button';
import FormInput from '../common/FormInput';
import ReasonDialog from '../common/ReasonDialog';

const ROLES: UserRole[] = ['STUDENT', 'GUARD', 'ADMIN', 'PRINCIPAL'];

/** Only the principal can do these. */
const StaffActions = ({ person, onDone }: { person: Person; onDone: () => void }) => {
  const [open, setOpen] = useState<'role' | 'name' | null>(null);
  const [role, pickRole] = useState(person.role);
  const [name, setName] = useState(person.name);
  return (
    <>
      <Button type="button" variant="secondary" onClick={() => { pickRole(person.role); setOpen('role'); }}>Change role</Button>
      {person.role !== 'STUDENT' && <Button type="button" variant="quiet" onClick={() => { setName(person.name); setOpen('name'); }}>Rename</Button>}
      {open === 'role' && (
        <ReasonDialog title={`Change ${person.name}'s role`} note="The change takes effect at once and is logged." confirmLabel="Change role" onClose={() => setOpen(null)}
          onConfirm={async (reason) => {
            if (role === person.role) throw new Error('Choose a different role');
            await setRole(person.id, role, reason);
            onDone();
          }}>
          <div className="form-field"><label htmlFor="new-role">New role</label><select id="new-role" value={role} onChange={(event) => pickRole(event.target.value as UserRole)}>{ROLES.map((entry) => <option key={entry} value={entry}>{roleLabel(entry)}</option>)}</select></div>
        </ReasonDialog>
      )}
      {open === 'name' && (
        <ReasonDialog title={`Rename ${person.name}`} note="Older log entries keep the old name." confirmLabel="Rename" onClose={() => setOpen(null)} onConfirm={async (reason) => { await renameStaff(person.id, name, reason); onDone(); }}>
          <FormInput id="staff-name" label="Name" required minLength={2} maxLength={60} value={name} onChange={(event) => setName(event.target.value)} />
        </ReasonDialog>
      )}
    </>
  );
};

export default StaffActions;
