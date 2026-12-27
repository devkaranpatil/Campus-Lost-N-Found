import { useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import Logo from '../common/Logo';
import Icon from '../common/Icon';
import UserMenu from './UserMenu';

const links = [
  { to: '/#how-it-works', label: 'How it works' },
  { to: '/receipt', label: 'Check a receipt' },
];

const TopNav = () => {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="topnav">
      <div className="topnav-inner">
        <Link to="/" className="topnav-brand" aria-label="CampusFind home">
          <Logo size={22} className="topnav-brand-mark" />
          <span>Campus<span>Find</span></span>
        </Link>

        <nav className="topnav-links" aria-label="Main navigation">
          {links.map((link) => (
            <NavLink key={link.to} to={link.to} end className="topnav-link">
              {link.label}
            </NavLink>
          ))}
        </nav>

        <div className="topnav-actions">
          <Link to="/login" className="topnav-signin">Sign in</Link>
          <Link to="/register" className="topnav-cta">Get started</Link>
        </div>

        <UserMenu />

        <button
          type="button"
          className="topnav-burger"
          aria-label="Open menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
        >
          <Icon name={menuOpen ? 'close' : 'menu'} size={22} />
        </button>
      </div>

      {menuOpen && (
        <nav className="topnav-mobile" aria-label="Mobile navigation">
          {links.map((link) => (
            <NavLink key={link.to} to={link.to} className="topnav-mobile-link" onClick={() => setMenuOpen(false)}>
              {link.label}
            </NavLink>
          ))}
          <Link to="/login" className="topnav-mobile-link" onClick={() => setMenuOpen(false)}>Sign in</Link>
          <Link to="/register" className="topnav-mobile-link topnav-mobile-link--cta" onClick={() => setMenuOpen(false)}>Get started</Link>
        </nav>
      )}
    </header>
  );
};

export default TopNav;
