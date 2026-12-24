import { Link, NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { useNotifications } from '../../hooks/useNotifications';
import Icon, { type IconName } from '../common/Icon';
import Logo from '../common/Logo';
import TopNav from './TopNav';
import UserMenu from './UserMenu';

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
  const { user, loading } = useAuth();
  const { unreadCount } = useNotifications();
  const unreadLabel = unreadCount > 99 ? '99+' : String(unreadCount);
  const { pathname } = useLocation();

  if (pathname === '/login' || pathname === '/register') return null;
  if (!loading && !user) return <TopNav />;

  const isAdmin = user?.role === 'GUARD';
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
          {!loading && <UserMenu placement="up" showName />}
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
