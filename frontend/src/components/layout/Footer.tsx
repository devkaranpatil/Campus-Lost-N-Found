import { Link } from 'react-router-dom';
import { NAV } from '../../custody/nav';
import { useAuth } from '../../hooks/useAuth';
import { Wordmark } from '../common/Logo';

const LEARN = { title: 'Learn', links: [['/#how-it-works', 'How it works'], ['/#features', 'Features']] };
const VISITOR = [
  { title: 'Lost something', links: [['/ask', 'Ask about an item'], ['/requests', 'My requests']] },
  LEARN,
  { title: 'Account', links: [['/login', 'Sign in'], ['/register', 'Create account'], ['/login?reset', 'Reset password']] },
];

const Footer = () => {
  const { user } = useAuth();
  const columns = user ? [
    { title: 'Your pages', links: NAV[user.role][0].items.slice(0, 3).map((item) => [item.to, item.label]) },
    LEARN,
    { title: 'Account', links: [['/account', 'Settings'], ['/account?tab=help', 'Help']] },
  ] : VISITOR;
  return (
  <footer className="footer">
    <div>
      <div className="footer-top">
        <h2>Picked something up? Take it to the guard desk.</h2>
        <Link to="/receipt" className="footer-cta">Check a finder receipt</Link>
      </div>
      <div className="footer-cols">
        <div>
          <Link to="/" className="wordmark" aria-label="Refound home"><Wordmark /></Link>
          <p>Lost and found for PICT.</p>
        </div>
        {columns.map((column) => (
          <nav key={column.title} aria-label={column.title}>
            <h3>{column.title}</h3>
            {column.links.map(([to, label]) => <Link key={to} to={to}>{label}</Link>)}
          </nav>
        ))}
      </div>
      <p className="footer-end">Student prototype with sample data. Not an official college service. <Link to="/privacy" className="underline">Privacy</Link></p>
    </div>
  </footer>
  );
};

export default Footer;
