import { Link } from 'react-router-dom';
import { getDeskSettings } from '../../api/desk';
import { useLoad } from '../../hooks/useLoad';
import type { UserRole } from '../../types/user';
import LoadState from '../common/LoadState';
import { Setting } from './Setting';

/** What staff work under. Read only here: the principal changes the high-value list on its own page, with a reason. */
const CollegeRules = ({ role }: { role: UserRole }) => {
  const { data, error, loading, reload } = useLoad(getDeskSettings);
  return (
    <LoadState loading={loading} error={error} onRetry={() => void reload()}>
      <Setting title="High-value categories" note="The principal must also approve the release of these.">
        <p className="m-0 font-medium">{data?.high_value_categories.join(', ') || 'None'}</p>
        {role === 'PRINCIPAL' && <Link to="/principal?tab=rules" className="text-link mt-3">Change the list</Link>}
      </Setting>
      <Setting title="Disposal"><p className="m-0">An unclaimed item can be proposed for disposal after <strong>{data?.disposal_after_days} days</strong> at the desk.</p></Setting>
      <Setting title="Always true">
        <ul className="list-disc space-y-1.5 pl-5 text-slate-700">
          <li>Whoever logged an item can't approve its release.</li>
          <li>Every decision needs a written reason.</li>
          <li>Five wrong pickup codes lock a release until an admin issues a new one.</li>
          <li>Log entries can't be changed or deleted.</li>
        </ul>
      </Setting>
    </LoadState>
  );
};

export default CollegeRules;
