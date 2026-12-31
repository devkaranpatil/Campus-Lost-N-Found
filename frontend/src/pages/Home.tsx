import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import MeaningDemo from '../components/home/MeaningDemo';
import ReturnStory from '../components/home/ReturnStory';
import ReceiptCheck from '../components/requests/ReceiptCheck';
import { homeFor } from '../custody/roles';
import { useAuth } from '../hooks/useAuth';
import { useLessMotion } from '../hooks/useLessMotion';
import './home.css';

const STEPS = [
  { title: 'Ask', copy: 'Say what you lost, where and when. Only the college sees it.' },
  { title: 'Get matched', copy: 'Your words are compared with what the guard desk holds.' },
  { title: 'Prove it', copy: 'Answer a few questions only the owner could. A person reads them.' },
  { title: 'Collect it', copy: 'Show your code and college ID at the guard desk.' },
];

const Home = () => {
  const { user } = useAuth();
  const { hash } = useLocation();
  const lessMotion = useLessMotion();
  const staff = user && user.role !== 'STUDENT';
  const target = staff ? homeFor(user.role) : user ? '/ask' : '/register';
  const label = staff ? 'Open my page' : 'Ask about a lost item';

  // Router links like /#features don't scroll on their own.
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: lessMotion ? 'auto' : 'smooth' });
  }, [hash, lessMotion]);

  return (
    <main className="home">
      <section className="home-hero">
        <div className="home-hero-inner">
          <div>
            <h1>Lost something on campus? <span>Let’s get it back.</span></h1>
            <p>Found items are kept safely at the PICT guard desk. Describe yours, prove it is yours, and collect it with your college ID.</p>
            <div className="home-actions">
              <Link to={target} className="hero-cta">{label}</Link>
              <Link to="/#how-it-works" className="hero-more">See how it works</Link>
            </div>
          </div>
          <ReturnStory />
        </div>
      </section>

      <section id="how-it-works" aria-labelledby="how-title">
        <h2 id="how-title">From lost to back in your hands</h2>
        <ol className="home-steps">
          {STEPS.map((step, index) => (
            <li key={step.title}><span aria-hidden="true">{index + 1}</span><h3>{step.title}</h3><p>{step.copy}</p></li>
          ))}
        </ol>
      </section>

      <section id="features" aria-labelledby="features-title">
        <h2 id="features-title">Fair to the owner, hard to cheat</h2>
        <div className="features">
          <article className="feature feature--meaning">
            <h3>It understands what you mean</h3>
            <p>You don’t have to guess the guard’s words. Pick what a student wrote:</p>
            <MeaningDemo />
          </article>

          <article className="feature feature--proof">
            <h3>You prove it is yours</h3>
            <p>You never see the item first, so nobody can copy the answers.</p>
            <ul className="chat" aria-label="Sample questions">
              <li>What brand, model and colour is it?</li>
              <li className="chat-mine">White, with a small scratch on the lid</li>
              <li>What engraving, scratches or damage does it have?</li>
            </ul>
          </article>

          <article className="feature feature--code">
            <h3>One code, one handover</h3>
            <p>It works only with your college ID, and five wrong tries lock it.</p>
            <strong className="sample-code" aria-label="Sample pickup code">K7M2QX</strong>
          </article>

          <article className="feature feature--receipt">
            <h3>Finders get a receipt</h3>
            <p>Handed something in? Type the code from the guard to see that the item was logged.</p>
            <ReceiptCheck />
          </article>
        </div>
        <dl className="promises">
          <div><dt>It keeps looking</dt><dd>If nothing matches today, your request stays on watch for 60 days and reopens by itself.</dd></div>
          <div><dt>People decide</dt><dd>Matching only starts the questions. College staff decide, and must write down why.</dd></div>
          <div><dt>Never one person alone</dt><dd>Whoever logged an item can’t approve its release. High-value items also need the principal.</dd></div>
        </dl>
      </section>
    </main>
  );
};

export default Home;
