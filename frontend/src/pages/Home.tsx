/**
 * Frontend page component rendered by the application router.
 *
 * File: frontend/src/pages/Home.tsx
 */

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getItemsRequest } from '../api/items';
import Button from '../components/common/Button';
import Icon from '../components/common/Icon';
import EmptyState from '../components/common/EmptyState';
import type { Item } from '../types/item';

const steps = [
  { n: '01', title: 'Report', copy: 'Report what you lost or found.' },
  { n: '02', title: 'Discover', copy: 'Browse reports around campus.' },
  { n: '03', title: 'Match', copy: 'Receive relevant match alerts.' },
  { n: '04', title: 'Return', copy: 'Complete the claim and hand-off.' },
];

const benefits = [
  { icon: 'location' as const, title: 'Campus-specific', copy: "Built around PICT's buildings, labs and hostels, not a generic form." },
  { icon: 'plus' as const, title: 'Easy reporting', copy: 'Post a lost or found item in under a minute.' },
  { icon: 'bell' as const, title: 'Match alerts', copy: 'Get notified when a report looks like a fit.' },
  { icon: 'clipboard' as const, title: 'Claim tracking', copy: 'Know exactly where every claim stands.' },
];

const Home = () => {
  const [recent, setRecent] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    getItemsRequest()
      .then((items) => {
        if (cancelled) return;
        setRecent(
          [...items]
            .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
            .slice(0, 4)
        );
      })
      .catch(() => setRecent([]))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <main className="app-page home-page">
      <section className="page-frame">
        <div className="home-hero">
          <div className="home-hero-content">
            <p className="home-overline">PICT lost &amp; found</p>
            <h1 className="home-title">Lost something on campus?<br /><em>Let&rsquo;s get it back.</em></h1>
            <p className="home-copy">
              CampusFind helps PICT students report lost and found items, discover relevant reports,
              and safely reconnect belongings with their owners.
            </p>
            <div className="hero-actions">
              <Link to="/login">
                <Button icon={<Icon name="plus" size={16} />}>Report an item</Button>
              </Link>
              <Link to="/browse">
                <Button variant="secondary" icon={<Icon name="search" size={16} />}>Browse reports</Button>
              </Link>
            </div>
          </div>

          <div className="home-hero-panel" aria-label="Recent campus reports">
            {loading ? (
              <div className="hero-case-stack">
                {[0, 1, 2].map((i) => <div className="hero-case hero-case--loading" key={i} />)}
              </div>
            ) : recent.length > 0 ? (
              <div className="hero-case-stack">
                {recent.slice(0, 3).map((item) => (
                  <Link to={`/items/${item._id}`} className="hero-case" key={item._id}>
                    <span className="hero-case-art"><Icon name={item.type === 'LOST' ? 'search' : 'box'} size={22} /></span>
                    <span>
                      <p>{item.type === 'LOST' ? 'Lost report' : 'Found report'}</p>
                      <strong>{item.title}</strong>
                      <small>{item.location}</small>
                    </span>
                    <span className="hero-case-status">{item.status}</span>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="hero-case-empty">
                <Icon name="box" size={22} />
                <p>No reports yet, be the first to post one.</p>
              </div>
            )}
            <p className="hero-trust"><span><Icon name="shield" size={15} /></span> A trusted hand-off starts here.</p>
          </div>
        </div>

        <section className="home-section" id="how-it-works">
          <div className="section-heading">
            <div>
              <p className="section-eyebrow">How it works</p>
              <h2>Four steps, one returned item</h2>
            </div>
          </div>
          <div className="home-steps home-steps--landing">
            {steps.map((step) => (
              <div className="home-step" key={step.n}>
                <span>{step.n}</span>
                <div><strong>{step.title}</strong><small>{step.copy}</small></div>
              </div>
            ))}
          </div>
        </section>

        <section className="home-section">
          <div className="section-heading">
            <div>
              <p className="section-eyebrow">Why CampusFind</p>
              <h2>Built for how PICT actually loses things</h2>
            </div>
          </div>
          <div className="category-grid">
            {benefits.map((b) => (
              <div className="category-card category-card--static" key={b.title}>
                <span><Icon name={b.icon} size={18} /></span>
                <strong>{b.title}</strong>
                <small>{b.copy}</small>
              </div>
            ))}
          </div>
        </section>

        <section className="home-section">
          <div className="section-heading">
            <div>
              <p className="section-eyebrow">Live around campus</p>
              <h2>Fresh on the desk</h2>
            </div>
            <Link className="text-link" to="/browse">See all reports <Icon name="arrow-right" size={15} /></Link>
          </div>
          {loading ? (
            <div className="live-feed">
              {[0, 1].map((i) => <div className="live-report live-report--loading" key={i} />)}
            </div>
          ) : recent.length > 0 ? (
            <div className="live-feed">
              {recent.map((item) => (
                <Link to={`/items/${item._id}`} className={`live-report live-report--${item.type.toLowerCase()}`} key={item._id}>
                  <span className="live-report-mark"><Icon name={item.type === 'LOST' ? 'search' : 'box'} size={19} /></span>
                  <span><span className="live-report-type">{item.type === 'LOST' ? 'Lost' : 'Found'}</span><strong>{item.title}</strong><small><Icon name="location" size={11} /> {item.location}</small></span>
                  <Icon name="arrow-up-right" size={17} />
                </Link>
              ))}
            </div>
          ) : (
            <EmptyState
              icon="box"
              title="Nothing posted yet"
              message="Reports from around campus will show up here as students post them."
              action={<Link to="/login"><Button icon={<Icon name="plus" size={16} />}>Report an item</Button></Link>}
            />
          )}
        </section>

        <section className="home-final-cta">
          <div>
            <h2>Lost something?<br />Start looking.</h2>
            <div className="hero-actions">
              <Link to="/browse"><Button variant="secondary">Browse reports</Button></Link>
              <Link to="/login"><Button>Report an item</Button></Link>
            </div>
          </div>
        </section>
      </section>

      <footer className="home-footer">
        <div className="home-footer-inner">
          <div>
            <strong>CampusFind</strong>
            <p>PICT Lost &amp; Found</p>
          </div>
          <nav>
            <Link to="/browse">Browse</Link>
            <a href="#how-it-works">How It Works</a>
            <Link to="/login">Sign In</Link>
            <Link to="/register">Create Account</Link>
          </nav>
        </div>
      </footer>
    </main>
  );
};

export default Home;
