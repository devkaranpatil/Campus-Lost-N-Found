import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { useTheme } from '../../hooks/useTheme';
import Icon, { type IconName } from '../common/Icon';

type NavItem = {
  to: string;
  label: string;
  icon: IconName;
  adminOnly?: boolean;
  authOnly?: boolean;
};

const navigation: NavItem[] = [
  { to: '/', label: 'Home', icon: 'home' },
  { to: '/browse', label: 'Explore reports', icon: 'search' },
  { to: '/dashboard', label: 'My dashboard', icon: 'dashboard', authOnly: true },
  { to: '/notifications', label: 'Match alerts', icon: 'bell', authOnly: true },
  { to: '/claims', label: 'My claims', icon: 'clipboard', authOnly: true },
  { to: '/admin', label: 'Guard desk', icon: 'shield', adminOnly: true },
];

const isVisible = (item: NavItem, signedIn: boolean, isAdmin: boolean) =>
  (!item.authOnly || signedIn) && (!item.adminOnly || isAdmin);

const Navbar = () => {
  const { user, logout, loading } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const { pathname } = useLocation();

  if (pathname === '/login' || pathname === '/register') return null;

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  const initials = user?.name
    .split(' ')
    .map((name) => name[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  const visibleNavigation = navigation.filter((item) =>
    isVisible(item, Boolean(user), user?.role === 'ADMIN'),
  );
  const reportTarget = user ? '/report/lost' : '/login';

  return (
    <>
      <aside className="sidebar">
        <div className="sidebar-top">
          <Link to={user ? '/dashboard' : '/'} className="brand" aria-label="CampusFind home">
            <span className="brand-mark"><Icon name="sparkle" size={18} /></span>
            <span>Campus<span>Find</span></span>
          </Link>
          <div className="sidebar-campus">
            <span className="sidebar-campus-dot" /> PICT community desk
          </div>
        </div>

        <nav className="sidebar-nav" aria-label="Main navigation">
          <p className="nav-caption">Workspace</p>
          {visibleNavigation.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) => `sidebar-link ${isActive ? 'sidebar-link--active' : ''}`}
            >
              <Icon name={item.icon} size={18} />
              <span>{item.label}</span>
              {item.to === '/notifications' && <span className="nav-live-dot" aria-label="Check match alerts" />}
            </NavLink>
          ))}
        </nav>

        <Link to={reportTarget} className="sidebar-report-link">
          <Icon name="plus" size={17} />
          <span>Report an item</span>
        </Link>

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
              <Link className="sidebar-profile" to="/dashboard">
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
        {visibleNavigation.map((item) => (
          <NavLink key={item.to} to={item.to} end={item.to === '/'} className={({ isActive }) => `mobile-nav-link ${isActive ? 'mobile-nav-link--active' : ''}`}>
            <Icon name={item.icon} size={19} />
            <span>{item.label.replace('Explore ', '').replace('My ', '')}</span>
          </NavLink>
        ))}
        <Link to={reportTarget} className="mobile-nav-link mobile-nav-link--report">
          <span className="mobile-report-mark"><Icon name="plus" size={19} /></span>
          <span>Report</span>
        </Link>
      </nav>
    </>
  );
};

export default Navbar;
