import { Link, NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import type { UserRole } from '../../types/user';
import { homeFor } from '../../custody/roles';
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

const alerts: NavItem = { to: '/notifications', label: 'Alerts', icon: 'bell' };
const account: NavItem = { to: '/account', label: 'Profile', icon: 'user' };
const earlier: NavItem = { to: '/earlier', label: 'Earlier reports', icon: 'calendar' };

const NAV: Record<UserRole, { place: string; groups: NavGroup[]; mobile: NavItem[] }> = {
  STUDENT: {
    place: 'PICT lost and found',
    groups: [
      { caption: 'My items', items: [{ to: '/requests', label: 'My requests', icon: 'clipboard' }, { to: '/receipts', label: 'My receipts', icon: 'check' }, alerts] },
      { caption: 'Account', items: [earlier, account] },
    ],
    mobile: [{ to: '/requests', label: 'Requests', icon: 'clipboard' }, { to: '/receipts', label: 'Receipts', icon: 'check' }, alerts],
  },
  GUARD: {
    place: 'PICT guard desk',
    groups: [{ caption: 'Guard desk', items: [{ to: '/desk', label: 'Desk', icon: 'shield' }, alerts] }, { caption: 'Account', items: [account] }],
    mobile: [{ to: '/desk', label: 'Desk', icon: 'shield' }, alerts],
  },
  ADMIN: {
    place: 'PICT administration',
    groups: [{ caption: 'College', items: [{ to: '/admin', label: 'Review', icon: 'clipboard' }, alerts] }, { caption: 'Account', items: [earlier, account] }],
    mobile: [{ to: '/admin', label: 'Review', icon: 'clipboard' }, alerts],
  },
  PRINCIPAL: {
    place: 'PICT principal',
    groups: [{ caption: 'College', items: [{ to: '/principal', label: 'Overview', icon: 'shield' }, alerts] }, { caption: 'Account', items: [earlier, account] }],
    mobile: [{ to: '/principal', label: 'Overview', icon: 'shield' }, alerts],
  },
};

const Navbar = () => {
  const { user, loading } = useAuth();
  const { unreadCount } = useNotifications();
  const unreadLabel = unreadCount > 99 ? '99+' : String(unreadCount);
  const { pathname } = useLocation();

  if (pathname === '/login' || pathname === '/register') return null;
  if (!loading && !user) return <TopNav />;

  const role = user?.role ?? 'STUDENT';
  const { place, groups, mobile } = NAV[role];

  return (
    <>
      <aside className="sidebar">
        <div className="sidebar-top">
          <Link to={homeFor(user?.role)} className="brand" aria-label="CampusFind home">
            <span className="brand-mark"><Logo size={18} /></span>
            <span>Campus<span>Find</span></span>
          </Link>
          <div className="sidebar-campus">
            <span className="sidebar-campus-dot" /> {place}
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

        {role === 'STUDENT' && (
          <Link to="/ask" className="sidebar-report-link">
            <Icon name="plus" size={17} />
            <span>Ask about an item</span>
          </Link>
        )}

        <div className="sidebar-bottom">
          <div className="sidebar-help">
            <span className="sidebar-help-icon"><Icon name="shield" size={16} /></span>
            <div><strong>Found something?</strong><small>Hand it to the guard desk and ask for a receipt.</small></div>
          </div>
          {!loading && <UserMenu placement="up" showName />}
        </div>
      </aside>

      <nav className="mobile-nav" aria-label="Mobile navigation">
        {mobile.map((item) => (
          <NavLink key={item.to} to={item.to} end={item.to === '/'} className={({ isActive }) => `mobile-nav-link ${isActive ? 'mobile-nav-link--active' : ''}`}>
            <Icon name={item.icon} size={19} />
            <span>{item.label}</span>
            {item.to === '/notifications' && unreadCount > 0 && <span className="nav-unread-badge nav-unread-badge--mobile" aria-label={`${unreadLabel} unread alerts`}>{unreadLabel}</span>}
          </NavLink>
        ))}
        {role === 'STUDENT' && (
          <Link to="/ask" className="mobile-nav-link mobile-nav-link--report">
            <span className="mobile-report-mark"><Icon name="plus" size={19} /></span>
            <span>Ask</span>
          </Link>
        )}
      </nav>
    </>
  );
};

export default Navbar;
