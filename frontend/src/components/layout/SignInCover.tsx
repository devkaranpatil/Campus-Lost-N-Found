import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { useAuth } from '../../hooks/useAuth';
import { useLessMotion } from '../../hooks/useLessMotion';
import { FOUND_HALF, LOST_HALF } from '../common/Logo';

const EASE = [0.16, 1, 0.3, 1] as const;
const JOIN = 0.38;
const SETTLE = 0.42;

/**
 * Plays once after someone signs in: the two halves join, then the logo moves
 * to its place in the panel while the page appears. Clicks pass through it.
 */
const SignInCover = () => {
  const { user, loading } = useAuth();
  const lessMotion = useLessMotion();
  const wasSignedOut = useRef(false);
  const [playing, setPlaying] = useState(false);
  const [target, setTarget] = useState<{ x: number; y: number; scale: number } | null>(null);

  // Before paint, so the page never flashes uncovered.
  useLayoutEffect(() => {
    if (loading) return;
    if (!user) { wasSignedOut.current = true; return; }
    if (wasSignedOut.current && !lessMotion) { setTarget(null); setPlaying(true); }
    wasSignedOut.current = false;
  }, [user, loading, lessMotion]);

  useEffect(() => {
    if (!playing) return;
    const move = window.setTimeout(() => {
      const place = document.querySelector('.sidebar .wordmark svg')?.getBoundingClientRect();
      const size = 7 * parseFloat(getComputedStyle(document.documentElement).fontSize);
      setTarget(place
        ? { x: place.left + place.width / 2 - window.innerWidth / 2, y: place.top + place.height / 2 - window.innerHeight / 2, scale: place.width / size }
        : { x: 0, y: 0, scale: 0.6 });
    }, JOIN * 1000);
    const end = window.setTimeout(() => setPlaying(false), (JOIN + SETTLE) * 1000 + 60);
    return () => { window.clearTimeout(move); window.clearTimeout(end); };
  }, [playing]);

  if (!playing) return null;
  return (
    <div className="signin-cover" aria-hidden="true">
      <motion.div className="signin-cover-bg" animate={{ opacity: target ? 0 : 1 }} transition={{ duration: SETTLE, ease: 'easeOut' }} />
      <motion.svg viewBox="6 6 52 52" animate={target ?? { x: 0, y: 0, scale: 1 }} transition={{ duration: SETTLE, ease: EASE }}>
        <motion.path d={LOST_HALF} fill="#fff" initial={{ x: -26, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ duration: JOIN, ease: EASE }} />
        <motion.path d={FOUND_HALF} fill="#ffc53d" initial={{ x: 26, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ duration: JOIN, ease: EASE }} />
      </motion.svg>
    </div>
  );
};

export default SignInCover;
