import { Link } from 'react-router-dom';
import { Wordmark } from '../common/Logo';

const COLUMNS = [
  { title: 'Lost something', links: [['/ask', 'Ask about an item'], ['/requests', 'My requests']] },
  { title: 'Learn', links: [['/#how-it-works', 'How it works'], ['/#features', 'Features']] },
  { title: 'Account', links: [['/login', 'Sign in'], ['/register', 'Create account'], ['/forgot-password', 'Reset password']] },
];

const Footer = () => (
  <footer className="footer on-deep">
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
        {COLUMNS.map((column) => (
          <nav key={column.title} aria-label={column.title}>
            <h3>{column.title}</h3>
            {column.links.map(([to, label]) => <Link key={to} to={to}>{label}</Link>)}
          </nav>
        ))}
      </div>
      <p className="footer-end">Student prototype with sample data. Not an official college service.</p>
    </div>
  </footer>
);

export default Footer;
