import { useEffect, useRef, useState } from 'react';
import { animate, motion, useInView, useMotionValue, useReducedMotion, useTransform } from 'motion/react';
import Icon from '../common/Icon';

/**
 * The hero's signature moment: a lost request and a found item drift in,
 * the matcher links them, and they join into one returned item. Loops while
 * on screen; reduced motion shows the finished match.
 */
type Phase = 'apart' | 'scan' | 'matched' | 'returned';
const SEQUENCE: [Phase, number][] = [['apart', 1300], ['scan', 1900], ['matched', 1700], ['returned', 2600]];
const EASE = [0.16, 1, 0.3, 1] as const;

const MatchStage = () => {
  const reduceMotion = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.4 });
  const [step, setStep] = useState(0);
  const phase: Phase = reduceMotion ? 'returned' : SEQUENCE[step][0];
  const joined = phase === 'matched' || phase === 'returned';

  const score = useMotionValue(0);
  const scoreText = useTransform(score, (value) => `${Math.round(value)}%`);

  useEffect(() => {
    if (reduceMotion || !inView) return;
    const timer = window.setTimeout(() => setStep((current) => (current + 1) % SEQUENCE.length), SEQUENCE[step][1]);
    return () => window.clearTimeout(timer);
  }, [step, inView, reduceMotion]);

  useEffect(() => {
    if (phase === 'scan') {
      score.set(0);
      const controls = animate(score, 94, { duration: 1.4, ease: EASE });
      return () => controls.stop();
    }
    if (phase === 'apart') score.set(0);
    else score.set(94);
  }, [phase, score]);

  const layoutTransition = { layout: { duration: reduceMotion ? 0 : 0.7, ease: EASE } };

  return (
    <div ref={ref} className={`match-stage ${joined ? 'is-joined' : ''}`} aria-label="How a match works: a lost request and an item at the desk are linked and the item goes home">
      <svg className="match-link" viewBox="0 0 400 400" preserveAspectRatio="none" aria-hidden="true">
        <motion.path
          d="M110 44 C 250 44, 150 232, 290 232"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeDasharray="1 7"
          strokeLinecap="round"
          initial={false}
          animate={{ pathLength: phase === 'scan' ? 1 : 0, opacity: phase === 'scan' ? 1 : 0 }}
          transition={{ duration: phase === 'scan' ? 1.1 : 0.3, ease: EASE }}
        />
      </svg>

      <motion.article layout transition={layoutTransition} className="match-card match-card--lost">
        <span className="match-card-art"><Icon name="search" size={20} /></span>
        <span>
          <small>Lost · Library, 2:10 pm</small>
          <strong>Black umbrella</strong>
        </span>
      </motion.article>

      <motion.article layout transition={layoutTransition} className="match-card match-card--found">
        <span className="match-card-art"><Icon name="box" size={20} /></span>
        <span>
          <small>Found · Canteen, 4:30 pm</small>
          <strong>Black umbrella</strong>
        </span>
      </motion.article>

      <motion.div
        className="match-score"
        initial={false}
        animate={{ opacity: phase === 'apart' ? 0 : 1, y: phase === 'apart' ? 8 : 0 }}
        transition={{ duration: 0.35, ease: EASE }}
      >
        <span className="match-check" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="18" height="18">
            <motion.path
              d="M5 12.5l4.5 4.5L19 7.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              initial={false}
              animate={{ pathLength: joined ? 1 : 0 }}
              transition={{ duration: 0.45, ease: EASE, delay: joined && !reduceMotion ? 0.35 : 0 }}
            />
          </svg>
        </span>
        <span>
          <strong>{joined ? 'Matched' : 'Checking'} <motion.span>{scoreText}</motion.span></strong>
          <small>Same colour, same day, 200 m apart</small>
        </span>
      </motion.div>

      <motion.p
        className="match-handover"
        initial={false}
        animate={{ opacity: phase === 'returned' ? 1 : 0, y: phase === 'returned' ? 0 : 10 }}
        transition={{ duration: 0.4, ease: EASE }}
      >
        <Icon name="shield" size={15} /> Handed over at the guard desk
      </motion.p>
    </div>
  );
};

export default MatchStage;
