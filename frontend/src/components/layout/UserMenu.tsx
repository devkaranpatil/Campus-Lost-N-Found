import { useEffect, useId, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { useAuth } from '../../hooks/useAuth';
import { roleLabel } from '../../custody/roles';
import Icon from '../common/Icon';

export const initialsOf = (name: string) =>
  name.split(' ').map((part) => part[0]).join('').slice(0, 2).toUpperCase();

/** The person's name, at the foot of the left panel or in the site header: settings and log out. */
const UserMenu = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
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

  if (!user) return null;

  return (
    <div className="user-menu" ref={rootRef}>
      <button type="button" className="user-menu-trigger" aria-haspopup="menu" aria-expanded={open} aria-controls={menuId} aria-label={`Account menu for ${user.name}`} onClick={() => setOpen((current) => !current)}>
        <span className="avatar">{initialsOf(user.name)}</span>
        <span className="user-menu-who">
          <strong>{user.name}</strong>
          <small>{roleLabel(user.role)}</small>
        </span>
        <Icon name="chevron-down" size={16} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            id={menuId} role="menu" className="user-menu-panel"
            initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, transition: { duration: 0.1 } }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          >
            <div className="user-menu-head"><strong>{user.name}</strong><small>{user.email}</small></div>
            <div className="user-menu-links">
              <Link role="menuitem" to="/account" onClick={close}><Icon name="settings" size={18} /> Settings</Link>
              <Link role="menuitem" to="/account?tab=appearance" onClick={close}><Icon name="moon" size={18} /> Appearance</Link>
              <Link role="menuitem" to="/account?tab=help" onClick={close}><Icon name="help" size={18} /> Help</Link>
              <button role="menuitem" type="button" className="user-menu-danger" onClick={() => void handleLogout()}><Icon name="log-out" size={18} /> Log out</button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default UserMenu;
