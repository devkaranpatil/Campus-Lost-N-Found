import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { motion, useReducedMotion, type Variants } from 'motion/react';
import { getItemsPageRequest } from '../api/items';
import Button from '../components/common/Button';
import Icon, { type IconName } from '../components/common/Icon';
import EmptyState from '../components/common/EmptyState';
import MatchStage from '../components/home/MatchStage';
import ReturnJourney from '../components/home/ReturnJourney';
import { useAuth } from '../hooks/useAuth';
import type { Item } from '../types/item';
import './home.css';

const EASE = [0.16, 1, 0.3, 1] as const;

const benefits: { icon: IconName; title: string; copy: string }[] = [
  { icon: 'location', title: 'Campus-specific', copy: "Built around PICT's buildings, labs and hostels, not a generic form." },
  { icon: 'sparkle', title: 'Matches by meaning', copy: '“Black brolly near the canteen” finds “dark umbrella, food court”.' },
  { icon: 'key', title: 'Proof before handover', copy: 'Owners answer a question only they would know, then pick up with a one-time code.' },
  { icon: 'bell', title: 'Alerts that reach you', copy: 'Get told the moment a report looks like yours, in the app or by email.' },
];

const HEADLINE = ['Lost', 'something', 'on', 'campus?'];

const Home = () => {
  const { user } = useAuth();
  const { hash } = useLocation();
  const reduceMotion = useReducedMotion();
  const [recent, setRecent] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);

  const reportTarget = user ? '/report/lost' : '/register';
  const reportLabel = user ? 'Report an item' : 'Get started free';

  useEffect(() => {
    let cancelled = false;
    // Newest first, so the first page of 4 is all the strip needs.
    getItemsPageRequest({}, 1, 4)
      .then(({ items }) => { if (!cancelled) setRecent(items); })
      .catch(() => { if (!cancelled) setRecent([]); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  // Router links like /#how-it-works don't scroll on their own.
  useEffect(() => {
    if (!hash) return;
    document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth' });
  }, [hash, reduceMotion]);

  const rise: Variants = {
    hidden: { opacity: 0, y: reduceMotion ? 0 : 18 },
    show: (i: number = 0) => ({ opacity: 1, y: 0, transition: { duration: 0.6, ease: EASE, delay: reduceMotion ? 0 : i * 0.07 } }),
  };

  return (
    <main className="app-page hm-page">
      <section className="hm-hero">
        <div className="hm-hero-copy">
          <h1 className="hm-title">
            <span className="sr-only">Lost something on campus? Let’s get it back.</span>
            <span aria-hidden="true">
              {HEADLINE.map((word, index) => (
                <span className="hm-word" key={word}>
                  <motion.span
                    initial={{ y: reduceMotion ? 0 : '105%' }}
                    animate={{ y: 0 }}
                    transition={{ duration: 0.8, ease: EASE, delay: reduceMotion ? 0 : 0.08 + index * 0.07 }}
                  >
                    {word}
                  </motion.span>
                </span>
              ))}
              <br />
              <span className="hm-word">
                <motion.em
                  initial={{ y: reduceMotion ? 0 : '105%' }}
                  animate={{ y: 0 }}
                  transition={{ duration: 0.8, ease: EASE, delay: reduceMotion ? 0 : 0.45 }}
                >
                  Let’s get it back.
                </motion.em>
              </span>
            </span>
          </h1>

          <motion.p className="hm-lede" variants={rise} initial="hidden" animate="show" custom={6}>
            Report what you lost or found, get matched with the right person, and hand it over safely at the
            guard desk. Made for PICT.
          </motion.p>

          <motion.div className="hero-actions" variants={rise} initial="hidden" animate="show" custom={7}>
            <Link to={reportTarget}><Button icon={<Icon name="plus" size={16} />}>{reportLabel}</Button></Link>
            <Link to="/browse"><Button variant="secondary" icon={<Icon name="search" size={16} />}>Browse reports</Button></Link>
          </motion.div>
        </div>

        <motion.div
          className="hm-hero-stage"
          initial={{ opacity: 0, scale: reduceMotion ? 1 : 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.9, ease: EASE, delay: reduceMotion ? 0 : 0.25 }}
        >
          <MatchStage />
        </motion.div>
      </section>

      <section className="hm-section hm-fresh" aria-labelledby="fresh-title">
        <div className="hm-section-head">
          <h2 id="fresh-title">Fresh on the desk</h2>
          <Link className="text-link" to="/browse">See all reports <Icon name="arrow-right" size={15} /></Link>
        </div>
        {loading ? (
          <div className="hm-fresh-grid">
            {[0, 1, 2, 3].map((i) => <div className="hm-fresh-card hm-fresh-card--loading" key={i} />)}
          </div>
        ) : recent.length > 0 ? (
          <motion.div className="hm-fresh-grid" initial="hidden" whileInView="show" viewport={{ once: true, amount: 0.3 }}>
            {recent.map((item, index) => (
              <motion.div key={item._id} variants={rise} custom={index}>
                <Link to={`/items/${item._id}`} className={`hm-fresh-card hm-fresh-card--${item.type.toLowerCase()}`}>
                  <span className="hm-fresh-type">
                    <Icon name={item.type === 'LOST' ? 'search' : 'box'} size={14} /> {item.type === 'LOST' ? 'Lost' : 'Found'}
                  </span>
                  <strong>{item.title}</strong>
                  <small><Icon name="location" size={12} /> {item.location}</small>
                  <span className="hm-fresh-go"><Icon name="arrow-up-right" size={17} /></span>
                </Link>
              </motion.div>
            ))}
          </motion.div>
        ) : (
          <EmptyState
            icon="box"
            title="Nothing posted yet"
            message="Reports from around campus show up here as students post them."
            action={<Link to={reportTarget}><Button icon={<Icon name="plus" size={16} />}>Post the first report</Button></Link>}
          />
        )}
      </section>

      <ReturnJourney />

      <section className="hm-section hm-why" aria-labelledby="why-title">
        <h2 id="why-title">Built for how PICT actually loses things.</h2>
        <motion.ul className="hm-why-list" initial="hidden" whileInView="show" viewport={{ once: true, amount: 0.25 }}>
          {benefits.map((benefit, index) => (
            <motion.li key={benefit.title} variants={rise} custom={index}>
              <span className="hm-why-icon"><Icon name={benefit.icon} size={18} /></span>
              <div>
                <strong>{benefit.title}</strong>
                <p>{benefit.copy}</p>
              </div>
            </motion.li>
          ))}
        </motion.ul>
      </section>

      <motion.section
        className="hm-final"
        initial={{ opacity: 0, y: reduceMotion ? 0 : 24 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.4 }}
        transition={{ duration: 0.7, ease: EASE }}
      >
        <h2>Lost something? Start looking.</h2>
        <p>The sooner it is reported, the sooner the person holding it can find you.</p>
        <div className="hero-actions">
          <Link to={reportTarget}><Button icon={<Icon name="plus" size={16} />}>{reportLabel}</Button></Link>
          <Link to="/browse"><Button variant="secondary">Browse reports</Button></Link>
        </div>
      </motion.section>

      <footer className="home-footer">
        <div className="home-footer-inner">
          <div>
            <strong>CampusFind</strong>
            <p>PICT Lost &amp; Found</p>
          </div>
          <nav aria-label="Footer">
            <Link to="/browse">Browse</Link>
            <Link to="/#how-it-works">How it works</Link>
            {user ? <Link to="/account">Your account</Link> : <><Link to="/login">Sign in</Link><Link to="/register">Create account</Link></>}
          </nav>
        </div>
      </footer>
    </main>
  );
};

export default Home;
