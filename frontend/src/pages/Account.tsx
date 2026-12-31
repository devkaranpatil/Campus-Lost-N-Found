import Icon, { type IconName } from '../components/common/Icon';
import PageHeader from '../components/common/PageHeader';
import AppearanceSettings from '../components/settings/AppearanceSettings';
import CollegeRules from '../components/settings/CollegeRules';
import HelpSettings from '../components/settings/HelpSettings';
import NotificationSettings from '../components/settings/NotificationSettings';
import PrivacySettings from '../components/settings/PrivacySettings';
import ProfileSettings from '../components/settings/ProfileSettings';
import SecuritySettings from '../components/settings/SecuritySettings';
import { useAuth } from '../hooks/useAuth';
import { useTab } from '../hooks/useTab';

type Section = 'profile' | 'security' | 'notifications' | 'appearance' | 'privacy' | 'rules' | 'help';
const SECTIONS: { id: Section; label: string; icon: IconName; staff?: boolean }[] = [
  { id: 'profile', label: 'Profile', icon: 'user' },
  { id: 'security', label: 'Security', icon: 'key' },
  { id: 'notifications', label: 'Notifications', icon: 'bell' },
  { id: 'appearance', label: 'Appearance', icon: 'sun' },
  { id: 'privacy', label: 'Privacy and data', icon: 'shield' },
  { id: 'rules', label: 'College rules', icon: 'clipboard', staff: true },
  { id: 'help', label: 'Help', icon: 'help' },
];

/** Settings, one section at a time. */
const Account = () => {
  const { user, setUser } = useAuth();
  const sections = SECTIONS.filter((section) => !section.staff || user?.role !== 'STUDENT');
  const [current, open] = useTab<Section>(sections.map((section) => section.id));
  if (!user) return null;
  return (
    <main className="app-page">
      <section className="page-frame max-w-5xl">
        <PageHeader title="Settings" />
        <div className="settings">
          <nav className="settings-nav" aria-label="Settings">
            {sections.map((section) => (
              <button key={section.id} type="button" aria-current={section.id === current ? 'page' : undefined} onClick={() => open(section.id)}><Icon name={section.icon} size={19} />{section.label}</button>
            ))}
          </nav>
          <div className="panel min-w-0">
            {current === 'profile' && <ProfileSettings user={user} setUser={setUser} />}
            {current === 'security' && <SecuritySettings setUser={setUser} />}
            {current === 'notifications' && <NotificationSettings />}
            {current === 'appearance' && <AppearanceSettings />}
            {current === 'privacy' && <PrivacySettings user={user} onLeft={() => setUser(null)} />}
            {current === 'rules' && <CollegeRules role={user.role} />}
            {current === 'help' && <HelpSettings role={user.role} />}
          </div>
        </div>
      </section>
    </main>
  );
};

export default Account;
