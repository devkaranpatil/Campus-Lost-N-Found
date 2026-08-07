import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/axios';
import Button from '../components/common/Button';
import Icon, { type IconName } from '../components/common/Icon';
import { useAuth } from '../hooks/useAuth';

type HealthStatus = 'checking' | 'connected' | 'error';

const activity: { type: 'Lost' | 'Found'; title: string; location: string; icon: IconName }[] = [
  { type: 'Lost', title: 'Black Boat earbuds', location: 'Library · Today', icon: 'sparkle' },
  { type: 'Found', title: 'Student ID card', location: 'Main Building · Today', icon: 'user' },
  { type: 'Found', title: 'Blue backpack', location: 'Canteen · Yesterday', icon: 'box' },
];

const categories: { label: string; detail: string; icon: IconName }[] = [
  { label: 'Electronics', detail: 'Phones, chargers & more', icon: 'sparkle' },
  { label: 'Essentials', detail: 'IDs, wallets & keys', icon: 'key' },
  { label: 'Study gear', detail: 'Books and materials', icon: 'file' },
  { label: 'Bags & clothing', detail: 'Everyday carry', icon: 'box' },
  { label: 'Everything else', detail: 'See every report', icon: 'tag' },
];

const Home = () => {
  const { user } = useAuth();
  const [status, setStatus] = useState<HealthStatus>('checking');

  useEffect(() => {
    api
      .get('/health')
      .then(() => setStatus('connected'))
      .catch(() => setStatus('error'));
  }, []);

  const connectionLabel = status === 'connected'
    ? 'Campus desk is live'
    : status === 'error'
      ? 'Demo mode — backend offline'
      : 'Connecting to campus desk';

  return (
    <main className="app-page home-page">
      <section className="page-frame">
        <div className="home-hero">
          <div className="home-hero-content">
            <span className={`connection-pill connection-pill--${status}`}>
              <span className="connection-dot" /> {connectionLabel}
            </span>
            <p className="home-overline">PICT lost &amp; found · made for campus</p>
            <h1 className="home-title">The good stuff <em>finds its way back.</em></h1>
            <p className="home-copy">
              A calmer, safer way to reunite campus belongings with their people. Post what you lost or found, get smart match alerts, and track the hand-off.
            </p>
            <div className="hero-actions">
              <Link to="/browse">
                <Button icon={<Icon name="search" size={16} />}>Explore reports</Button>
              </Link>
              <Link to={user ? '/report/found' : '/login'}>
                <Button variant="secondary" icon={<Icon name="plus" size={16} />}>Report a find</Button>
              </Link>
            </div>
          </div>

          <div className="home-hero-panel" aria-label="Example item reports">
            <div className="hero-case-stack">
              {activity.map((item) => (
                <div className="hero-case" key={item.title}>
                  <span className="hero-case-art"><Icon name={item.icon} size={25} /></span>
                  <span>
                    <p>{item.type} report</p>
                    <strong>{item.title}</strong>
                    <small>{item.location}</small>
                  </span>
                  <span className="hero-case-status">OPEN</span>
                </div>
              ))}
            </div>
            <p className="hero-trust"><span><Icon name="shield" size={15} /></span> A trusted hand-off starts here.</p>
          </div>
        </div>

        <div className="home-stat-strip">
          <div className="home-stat"><span className="home-stat-icon"><Icon name="sparkle" size={18} /></span><span><strong>Smart match alerts</strong><span>Get notified when something looks right.</span></span></div>
          <div className="home-stat"><span className="home-stat-icon"><Icon name="shield" size={18} /></span><span><strong>A safer hand-off</strong><span>Clear status and claim tracking.</span></span></div>
          <div className="home-stat"><span className="home-stat-icon"><Icon name="dashboard" size={18} /></span><span><strong>One tidy desk</strong><span>Every report and claim in one place.</span></span></div>
        </div>

        <section className="home-section">
          <div className="section-heading">
            <div>
              <p className="section-eyebrow">Start where it feels familiar</p>
              <h2>What are you looking for?</h2>
            </div>
            <Link className="text-link" to="/browse">Browse all reports <Icon name="arrow-right" size={15} /></Link>
          </div>
          <div className="category-grid">
            {categories.map((category) => (
              <Link className="category-card" to="/browse" key={category.label}>
                <span><Icon name={category.icon} size={18} /></span>
                <strong>{category.label}</strong>
                <small>{category.detail}</small>
                <Icon name="arrow-up-right" size={15} />
              </Link>
            ))}
          </div>
        </section>

        <section className="home-section">
          <div className="section-heading">
            <div>
              <p className="section-eyebrow">Live around campus</p>
              <h2>Fresh on the desk</h2>
              <p>Have a look at recent reports, or add yours so classmates know what to look out for.</p>
            </div>
            <Link className="text-link" to="/browse">See the activity <Icon name="arrow-right" size={15} /></Link>
          </div>
          <div className="home-live-grid">
            <div className="live-feed">
              {activity.map((item) => (
                <Link to="/browse" className={`live-report live-report--${item.type.toLowerCase()}`} key={`feed-${item.title}`}>
                  <span className="live-report-mark"><Icon name={item.icon} size={19} /></span>
                  <span><span className="live-report-type">{item.type} today</span><strong>{item.title}</strong><small><Icon name="location" size={11} /> {item.location}</small></span>
                  <Icon name="arrow-up-right" size={17} />
                </Link>
              ))}
            </div>
            <aside className="home-how-it-works">
              <p className="section-eyebrow">Simple by design</p>
              <h3>Three little steps, one big return.</h3>
              <div className="home-steps">
                <div className="home-step"><span>1</span><div><strong>Post the details</strong><small>Tell people exactly what happened.</small></div></div>
                <div className="home-step"><span>2</span><div><strong>Connect safely</strong><small>Use the report and claim flow to confirm.</small></div></div>
                <div className="home-step"><span>3</span><div><strong>Close the loop</strong><small>Mark it returned and make someone’s day.</small></div></div>
              </div>
            </aside>
          </div>
        </section>
      </section>
    </main>
  );
};

export default Home;
