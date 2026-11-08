import { useEffect, useState } from 'react';
import { resendVerificationRequest } from '../../api/auth';
import { useAuth } from '../../hooks/useAuth';
import { getErrorMessage } from '../../utils/getErrorMessage';
import Button from '../common/Button';
import Icon from '../common/Icon';

/** Nudges unverified students: they can browse, but posting needs a confirmed email. */
const VerifyEmailBanner = () => {
  const { user, refreshUser } = useAuth();
  const [status, setStatus] = useState('');
  const [sending, setSending] = useState(false);
  const needsVerification = Boolean(user && !user.emailVerified);

  // People usually verify in their mail app and come back: re-check then.
  useEffect(() => {
    if (!needsVerification) return undefined;
    const recheck = () => {
      if (document.visibilityState === 'visible') void refreshUser().catch(() => undefined);
    };
    document.addEventListener('visibilitychange', recheck);
    window.addEventListener('focus', recheck);
    return () => {
      document.removeEventListener('visibilitychange', recheck);
      window.removeEventListener('focus', recheck);
    };
  }, [needsVerification, refreshUser]);

  if (!user || user.emailVerified) return null;

  const resend = async () => {
    setSending(true);
    try {
      setStatus(await resendVerificationRequest());
      // If it turns out the email was already confirmed, this hides the banner.
      await refreshUser();
    } catch (err) {
      setStatus(getErrorMessage(err, 'Could not send the email - try again in a few minutes'));
    } finally {
      setSending(false);
    }
  };

  return (
    <div role="status" className="mx-4 mt-4 flex flex-wrap items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 sm:mx-6">
      <Icon name="mail" size={18} />
      <p className="min-w-0 flex-1">
        <strong>Confirm your email to post reports and claims.</strong>{' '}
        We sent a link to {user.email}.{status ? ` ${status}.` : ''}
      </p>
      <Button type="button" variant="secondary" loading={sending} onClick={() => void resend()}>
        Resend email
      </Button>
    </div>
  );
};

export default VerifyEmailBanner;
