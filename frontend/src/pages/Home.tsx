import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { motion, useReducedMotion, type Variants } from 'motion/react';
import Button from '../components/common/Button';
import Icon, { type IconName } from '../components/common/Icon';
import MatchStage from '../components/home/MatchStage';
import ReturnJourney from '../components/home/ReturnJourney';
import { homeFor } from '../custody/roles';
import { useAuth } from '../hooks/useAuth';
import './home.css';

const EASE = [0.16, 1, 0.3, 1] as const;

const benefits: { icon: IconName; title: string; copy: string }[] = [
  { icon: 'location', title: 'Campus-specific', copy: "Built around PICT's buildings, labs and hostels, not a generic form." },
  { icon: 'sparkle', title: 'Matches by meaning', copy: '“Black brolly near the canteen” finds “dark umbrella, food court”.' },
  { icon: 'key', title: 'Proof before handover', copy: 'The college checks your answers, then you collect with a one-time code and your college ID.' },
  { icon: 'bell', title: 'It keeps looking', copy: 'If nothing matches today, we keep looking and tell you when something does.' },
];

const HEADLINE = ['Lost', 'something', 'on', 'campus?'];

const Home = () => {
  const { user } = useAuth();
  const { hash } = useLocation();
  const reduceMotion = useReducedMotion();

  const staff = user && user.role !== 'STUDENT';
  const mainTarget = staff ? homeFor(user.role) : user ? '/ask' : '/register';
  const mainLabel = staff ? 'Open my page' : user ? 'Ask about a lost item' : 'Get started';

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
            Found items are kept safely at the guard desk. Describe what you lost, prove it is yours, and
            collect it with your college ID. Made for PICT.
          </motion.p>

          <motion.div className="hero-actions" variants={rise} initial="hidden" animate="show" custom={7}>
            <Link to={mainTarget}><Button icon={<Icon name="plus" size={16} />}>{mainLabel}</Button></Link>
            <Link to="/receipt"><Button variant="secondary" icon={<Icon name="clipboard" size={16} />}>Check a receipt</Button></Link>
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
        <h2>Lost something? Ask the desk.</h2>
        <p>Found something? Take it to the guard desk and ask for a receipt.</p>
        <div className="hero-actions">
          <Link to={mainTarget}><Button icon={<Icon name="plus" size={16} />}>{mainLabel}</Button></Link>
          <Link to="/receipt"><Button variant="secondary">Check a receipt</Button></Link>
        </div>
      </motion.section>

      <footer className="home-footer">
        <div className="home-footer-inner">
          <div>
            <strong>CampusFind</strong>
            <p>PICT Lost &amp; Found</p>
          </div>
          <nav aria-label="Footer">
            <Link to="/receipt">Check a receipt</Link>
            <Link to="/#how-it-works">How it works</Link>
            {user ? <Link to="/account">Your account</Link> : <><Link to="/login">Sign in</Link><Link to="/register">Create account</Link></>}
          </nav>
        </div>
      </footer>
    </main>
  );
};

export default Home;
