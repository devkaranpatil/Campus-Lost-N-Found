import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import { FOUND_HALF, LOST_HALF, Wordmark } from '../common/Logo';

const EASE = [0.16, 1, 0.3, 1] as const;

/** The dark side of the sign-in and register pages. The halves wait apart; signing in joins them. */
const AuthStory = ({ title, copy }: { title: string; copy: string }) => (
  <section className="auth-story on-deep">
    <Link to="/" className="wordmark" aria-label="Refound home"><Wordmark /></Link>
    <svg className="auth-halves" viewBox="-2 6 68 52" aria-hidden="true">
      <motion.path d={LOST_HALF} fill="#fff" initial={{ x: -14, opacity: 0 }} animate={{ x: -5, opacity: 1 }} transition={{ duration: 0.8, ease: EASE }} />
      <motion.path d={FOUND_HALF} fill="#ffc53d" initial={{ x: 14, opacity: 0 }} animate={{ x: 5, opacity: 1 }} transition={{ duration: 0.8, ease: EASE }} />
    </svg>
    <div>
      <h1>{title}</h1>
      <p className="auth-copy">{copy}</p>
    </div>
  </section>
);

export default AuthStory;
