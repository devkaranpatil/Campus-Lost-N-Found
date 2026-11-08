import { useAuth } from '../../hooks/useAuth';
import Icon from '../common/Icon';

/** Suspended students can still browse but cannot post; tell them why. */
const VerifyEmailBanner = () => {
  const { user } = useAuth();
  if (!user?.suspended) return null;
  return (
    <div role="status" className="mx-4 mt-4 flex items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900 sm:mx-6">
      <Icon name="shield" size={18} />
      <p>
        <strong>Your CampusFind account is suspended</strong>
        {user.suspendedReason ? `: ${user.suspendedReason}` : ''}. You can browse, but not post reports, claims or messages. Contact campus security.
      </p>
    </div>
  );
};

export default VerifyEmailBanner;
