import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { currentItem, NAV, phoneItems, type NavItem } from '../../custody/nav';
import { homeFor } from '../../custody/roles';
import { useAuth } from '../../hooks/useAuth';
import { useNotifications } from '../../hooks/useNotifications';
import type { UserRole } from '../../types/user';
import Icon from '../common/Icon';
import { Wordmark } from '../common/Logo';
import UserMenu from './UserMenu';

const UnreadBadge = () => {
  const { unreadCount } = useNotifications();
  if (!unreadCount) return null;
  const text = unreadCount > 99 ? '99+' : String(unreadCount);
  return <span className="nav-badge" aria-label={`${text} unread alerts`}>{text}</span>;
};

const NavLinks = ({ role, active, only }: { role: UserRole; active?: NavItem; only?: (item: NavItem) => boolean }) => (
  <>
    {NAV[role].map((group, index) => {
      const items = only ? group.items.filter(only) : group.items;
      return items.length > 0 && (
        <div key={group.caption ?? index}>
          {group.caption && <p className="nav-caption">{group.caption}</p>}
          {items.map((item) => (
            <Link key={item.to} to={item.to} aria-current={item === active ? 'page' : undefined} className={`sidebar-link ${item === active ? 'sidebar-link--active' : ''}`}>
              <Icon name={item.icon} size={19} />
              <span>{item.label}</span>
              {item.to === '/notifications' && <UnreadBadge />}
            </Link>
          ))}
        </div>
      );
    })}
  </>
);

/** The left panel on a wide screen; a top bar, bottom bar and More sheet on a phone. */
const Navbar = ({ role }: { role: UserRole }) => {
  const { user } = useAuth();
  const { pathname, search } = useLocation();
  const [more, setMore] = useState(false);
  const active = currentItem(role, pathname, search);
  const phone = phoneItems(role);
  const inMore = (item: NavItem) => !phone.includes(item);

  useEffect(() => setMore(false), [pathname, search]);
  useEffect(() => {
    if (!more) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setMore(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [more]);

  return (
    <>
      <aside className="sidebar on-deep">
        <Link to={homeFor(user?.role)} className="wordmark" aria-label="Refound home"><Wordmark /></Link>
        <nav className="sidebar-nav" aria-label="Main navigation"><NavLinks role={role} active={active} /></nav>
        <UserMenu />
      </aside>

      {more && (
        <>
          <button type="button" className="more-backdrop" aria-label="Close menu" onClick={() => setMore(false)} />
          <nav className="more-sheet page-in" aria-label="More pages"><NavLinks role={role} active={active} only={inMore} /></nav>
        </>
      )}
      <nav className="mobile-nav" aria-label="Mobile navigation">
        {phone.map((item) => (
          <Link key={item.to} to={item.to} aria-current={item === active ? 'page' : undefined} className={`mobile-nav-link ${item === active && !more ? 'mobile-nav-link--active' : ''}`}>
            <Icon name={item.icon} size={20} />
            <span>{item.short ?? item.label}</span>
            {item.to === '/notifications' && <UnreadBadge />}
          </Link>
        ))}
        <button type="button" aria-expanded={more} className={`mobile-nav-link ${more || (active && inMore(active)) ? 'mobile-nav-link--active' : ''}`} onClick={() => setMore((open) => !open)}>
          <Icon name="menu" size={20} />
          <span>More</span>
        </button>
      </nav>
    </>
  );
};

export default Navbar;
