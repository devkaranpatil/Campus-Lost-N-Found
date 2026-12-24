import { useAuth } from '../../hooks/useAuth';
import Icon from '../common/Icon';

/** Suspended people can read their own records but do nothing else; tell them why. */
const VerifyEmailBanner = () => {
  const { user } = useAuth();
  if (!user?.suspended) return null;
  return (
    <div role="status" className="mx-4 mt-4 flex items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900 sm:mx-6">
      <Icon name="shield" size={18} />
      <p>
        <strong>Your CampusFind account is suspended</strong>
        {user.suspendedReason ? `: ${user.suspendedReason}` : ''}. You can read your records but not send requests or messages. Contact the college office.
      </p>
    </div>
  );
};

export default VerifyEmailBanner;
