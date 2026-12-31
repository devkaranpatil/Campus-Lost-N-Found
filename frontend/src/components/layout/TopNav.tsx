import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTheme } from '../../hooks/useTheme';
import Icon from '../common/Icon';
import { Wordmark } from '../common/Logo';

const links = [
  { to: '/#how-it-works', label: 'How it works' },
  { to: '/#features', label: 'Features' },
  { to: '/receipt', label: 'Check a receipt' },
];

/** The header visitors see. */
const TopNav = () => {
  const { pathname, hash } = useLocation();
  const { theme, setTheme } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const next = theme === 'dark' ? 'light' : 'dark';

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  useEffect(() => setMenuOpen(false), [pathname, hash]);

  return (
    <header className={`topnav ${scrolled || menuOpen ? 'topnav--scrolled' : ''}`}>
      <div className="topnav-inner">
        <Link to="/" className="wordmark" aria-label="Refound home"><Wordmark size={30} /></Link>
        <nav className="topnav-links" aria-label="Main navigation">
          {links.map((link) => <Link key={link.to} to={link.to} aria-current={link.to === pathname ? 'page' : undefined} className="topnav-link">{link.label}</Link>)}
        </nav>
        <div className="topnav-actions">
          <button type="button" className="icon-button" aria-label={`Use the ${next} theme`} onClick={() => setTheme(next)}><Icon name={theme === 'dark' ? 'sun' : 'moon'} size={19} /></button>
          <Link to="/login" className="topnav-signin">Sign in</Link>
          <Link to="/register" className="topnav-cta">Get started</Link>
          <button type="button" className="icon-button topnav-burger" aria-label={menuOpen ? 'Close menu' : 'Open menu'} aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}>
            <Icon name={menuOpen ? 'close' : 'menu'} size={22} />
          </button>
        </div>
      </div>
      {menuOpen && (
        <nav className="topnav-mobile page-in" aria-label="Mobile navigation">
          {links.map((link) => <Link key={link.to} to={link.to} onClick={() => setMenuOpen(false)}>{link.label}</Link>)}
          <Link to="/login">Sign in</Link>
          <Link to="/register">Get started</Link>
        </nav>
      )}
    </header>
  );
};

export default TopNav;
