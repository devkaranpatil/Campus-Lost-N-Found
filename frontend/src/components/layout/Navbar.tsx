import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { useTheme } from '../../hooks/useTheme';
import { useNotifications } from '../../hooks/useNotifications';
import Icon, { type IconName } from '../common/Icon';
import Logo from '../common/Logo';
import TopNav from './TopNav';

type NavItem = {
  to: string;
  label: string;
  icon: IconName;
};

type NavGroup = {
  caption: string;
  items: NavItem[];
};

const studentGroups: NavGroup[] = [
  {
    caption: 'Home',
    items: [
      { to: '/dashboard', label: 'Dashboard', icon: 'dashboard' },
      { to: '/browse', label: 'Browse reports', icon: 'search' },
    ],
  },
  {
    caption: 'My activity',
    items: [
      { to: '/dashboard', label: 'My reports', icon: 'file' },
      { to: '/notifications', label: 'Alerts', icon: 'bell' },
      { to: '/claims', label: 'My claims', icon: 'clipboard' },
    ],
  },
  {
    caption: 'Account',
    items: [{ to: '/account', label: 'Profile', icon: 'user' }],
  },
];

const guardGroups: NavGroup[] = [
  {
    caption: 'Guard desk',
    items: [
      { to: '/admin', label: 'Overview', icon: 'shield' },
      { to: '/browse', label: 'Browse reports', icon: 'search' },
    ],
  },
  {
    caption: 'Account',
    items: [{ to: '/account', label: 'Profile', icon: 'user' }],
  },
];

const mobileItems: NavItem[] = [
  { to: '/dashboard', label: 'Dashboard', icon: 'dashboard' },
  { to: '/browse', label: 'Browse', icon: 'search' },
  { to: '/notifications', label: 'Alerts', icon: 'bell' },
  { to: '/claims', label: 'Claims', icon: 'clipboard' },
];

const guardMobileItems: NavItem[] = [
  { to: '/admin', label: 'Overview', icon: 'shield' },
  { to: '/browse', label: 'Browse', icon: 'search' },
];

const Navbar = () => {
  const { user, logout, loading } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { unreadCount } = useNotifications();
  const unreadLabel = unreadCount > 99 ? '99+' : String(unreadCount);
  const navigate = useNavigate();
  const { pathname } = useLocation();

  if (pathname === '/login' || pathname === '/register') return null;
  if (!loading && !user) return <TopNav />;

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  const isAdmin = user?.role === 'ADMIN';
  const initials = user?.name
    .split(' ')
    .map((name) => name[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  const groups = isAdmin ? guardGroups : studentGroups;
  const visibleMobileItems = isAdmin ? guardMobileItems : mobileItems;
  const reportTarget = user ? '/report/lost' : '/login';

  return (
    <>
      <aside className="sidebar">
        <div className="sidebar-top">
          <Link to={user ? '/dashboard' : '/'} className="brand" aria-label="CampusFind home">
            <span className="brand-mark"><Logo size={18} /></span>
            <span>Campus<span>Find</span></span>
          </Link>
          <div className="sidebar-campus">
            <span className="sidebar-campus-dot" /> {isAdmin ? 'PICT campus security' : 'PICT community desk'}
          </div>
        </div>

        <nav className="sidebar-nav" aria-label="Main navigation">
          {groups.map((group) => (
            <div key={group.caption}>
              <p className="nav-caption">{group.caption}</p>
              {group.items.map((item) => (
                <NavLink
                  key={item.to + item.label}
                  to={item.to}
                  end={item.to === '/'}
                  className={({ isActive }) => `sidebar-link ${isActive ? 'sidebar-link--active' : ''}`}
                >
                  <Icon name={item.icon} size={18} />
                  <span>{item.label}</span>
                  {item.to === '/notifications' && unreadCount > 0 && <span className="nav-unread-badge" aria-label={`${unreadLabel} unread alerts`}>{unreadLabel}</span>}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        {!isAdmin && (
          <Link to={reportTarget} className="sidebar-report-link">
            <Icon name="plus" size={17} />
            <span>Report an item</span>
          </Link>
        )}

        <div className="sidebar-bottom">
          <div className="sidebar-help">
            <span className="sidebar-help-icon"><Icon name="shield" size={16} /></span>
            <div><strong>Better together</strong><small>Every report helps someone get home.</small></div>
          </div>
          <button type="button" className="sidebar-link sidebar-control" onClick={toggleTheme}>
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={18} />
            <span>{theme === 'dark' ? 'Use light theme' : 'Use dark theme'}</span>
          </button>

          {loading ? null : user ? (
            <div className="sidebar-profile-wrap">
              <Link className="sidebar-profile" to="/account">
                <span className="avatar">{initials}</span>
                <span><strong>{user.name}</strong><small>{user.role === 'ADMIN' ? 'Campus security' : 'Campus member'}</small></span>
              </Link>
              <button type="button" className="profile-logout" onClick={() => void handleLogout()} aria-label="Log out">
                <Icon name="log-out" size={17} />
              </button>
            </div>
          ) : (
            <div className="sidebar-guest">
              <p>Post reports, receive match alerts, and help your campus.</p>
              <Link to="/login">Sign in</Link>
              <Link to="/register">Create free account</Link>
            </div>
          )}
        </div>
      </aside>

      <nav className="mobile-nav" aria-label="Mobile navigation">
        {visibleMobileItems.map((item) => (
          <NavLink key={item.to} to={item.to} end={item.to === '/'} className={({ isActive }) => `mobile-nav-link ${isActive ? 'mobile-nav-link--active' : ''}`}>
            <Icon name={item.icon} size={19} />
            <span>{item.label}</span>
            {item.to === '/notifications' && unreadCount > 0 && <span className="nav-unread-badge nav-unread-badge--mobile" aria-label={`${unreadLabel} unread alerts`}>{unreadLabel}</span>}
          </NavLink>
        ))}
        {!isAdmin && (
          <Link to={reportTarget} className="mobile-nav-link mobile-nav-link--report">
            <span className="mobile-report-mark"><Icon name="plus" size={19} /></span>
            <span>Report</span>
          </Link>
        )}
      </nav>
    </>
  );
};

export default Navbar;
