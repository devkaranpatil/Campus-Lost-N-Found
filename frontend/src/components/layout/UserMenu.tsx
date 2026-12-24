import { useEffect, useId, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useAuth } from '../../hooks/useAuth';
import { useTheme } from '../../hooks/useTheme';
import Icon from '../common/Icon';

interface UserMenuProps {
  /** Opens upward from the sidebar foot, downward from a top bar. */
  placement?: 'up' | 'down';
  /** Shows the name beside the avatar (desktop sidebar). */
  showName?: boolean;
}

const initialsOf = (name: string) =>
  name.split(' ').map((part) => part[0]).join('').slice(0, 2).toUpperCase();

/** The account button: theme, profile and sign-in/out live behind the user icon. */
const UserMenu = ({ placement = 'down', showName = false }: UserMenuProps) => {
  const { user, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const navigate = useNavigate();
  const reduceMotion = useReducedMotion();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const close = () => setOpen(false);
  const handleLogout = async () => {
    close();
    await logout();
    navigate('/');
  };

  const fromY = placement === 'up' ? 8 : -8;

  return (
    <div className={`user-menu user-menu--${placement}`} ref={rootRef}>
      <button
        type="button"
        className={`user-menu-trigger ${showName ? 'user-menu-trigger--wide' : ''}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={user ? `Account menu for ${user.name}` : 'Account and theme'}
        onClick={() => setOpen((current) => !current)}
      >
        <span className="avatar">{user ? initialsOf(user.name) : <Icon name="user" size={17} />}</span>
        {showName && user && (
          <span className="user-menu-who">
            <strong>{user.name}</strong>
            <small>{user.role === 'GUARD' ? 'Campus security' : 'Campus member'}</small>
          </span>
        )}
        {showName && <Icon name="chevron-down" size={15} />}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            id={menuId}
            role="menu"
            className="user-menu-panel"
            initial={{ opacity: 0, y: reduceMotion ? 0 : fromY, scale: reduceMotion ? 1 : 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: reduceMotion ? 0 : fromY / 2, scale: reduceMotion ? 1 : 0.98, transition: { duration: 0.12 } }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          >
            {user ? (
              <div className="user-menu-head">
                <strong>{user.name}</strong>
                <small>{user.email}</small>
              </div>
            ) : (
              <div className="user-menu-head">
                <strong>Welcome to CampusFind</strong>
                <small>Sign in with your PICT email to post and claim.</small>
              </div>
            )}

            <div className="user-menu-theme" role="group" aria-label="Theme">
              {(['light', 'dark'] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  role="menuitemradio"
                  aria-checked={theme === option}
                  className={theme === option ? 'is-active' : ''}
                  onClick={() => setTheme(option)}
                >
                  {theme === option && (
                    <motion.span layoutId={`${menuId}-theme`} className="user-menu-theme-pill" transition={{ duration: reduceMotion ? 0 : 0.25, ease: [0.16, 1, 0.3, 1] }} />
                  )}
                  <Icon name={option === 'light' ? 'sun' : 'moon'} size={15} />
                  <span>{option === 'light' ? 'Light' : 'Dark'}</span>
                </button>
              ))}
            </div>

            <div className="user-menu-links">
              {user ? (
                <>
                  <Link role="menuitem" to={user.role === 'GUARD' ? '/admin' : '/dashboard'} onClick={close}>
                    <Icon name={user.role === 'GUARD' ? 'shield' : 'dashboard'} size={16} />
                    {user.role === 'GUARD' ? 'Guard desk' : 'Dashboard'}
                  </Link>
                  <Link role="menuitem" to="/account" onClick={close}><Icon name="settings" size={16} /> Profile &amp; settings</Link>
                  <button role="menuitem" type="button" className="user-menu-danger" onClick={() => void handleLogout()}>
                    <Icon name="log-out" size={16} /> Log out
                  </button>
                </>
              ) : (
                <>
                  <Link role="menuitem" to="/login" onClick={close}><Icon name="key" size={16} /> Sign in</Link>
                  <Link role="menuitem" to="/register" onClick={close} className="user-menu-primary"><Icon name="plus" size={16} /> Create free account</Link>
                  <Link role="menuitem" to="/login?mode=guard" onClick={close}><Icon name="shield" size={16} /> Guard sign in</Link>
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default UserMenu;
