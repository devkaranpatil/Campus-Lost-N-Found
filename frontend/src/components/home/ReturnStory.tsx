import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { useLessMotion } from '../../hooks/useLessMotion';
import Icon from '../common/Icon';

const EASE = [0.16, 1, 0.3, 1] as const;

/** The logo as a sample story: the student's half and the desk's half meet, and a pickup code follows. Plays once. */
const ReturnStory = () => {
  const lessMotion = useLessMotion();
  const [stage, setStage] = useState(0);
  const now = lessMotion ? 2 : stage;

  useEffect(() => {
    if (lessMotion) return;
    const timers = [window.setTimeout(() => setStage(1), 1500), window.setTimeout(() => setStage(2), 2500)];
    return () => timers.forEach(window.clearTimeout);
  }, [lessMotion]);

  const spring = { duration: 0.9, ease: EASE };
  return (
    <figure className="story">
      <div className="story-stage">
        <motion.div className="story-half story-half--lost" initial={{ x: '-34%', opacity: 0 }} animate={{ x: now ? '0%' : '-9%', opacity: 1 }} transition={spring}>
          <small>Lost</small>
          <strong>My AirPods</strong>
          <span>In the library, after lunch</span>
        </motion.div>
        <motion.div className="story-half story-half--found" initial={{ x: '34%', opacity: 0 }} animate={{ x: now ? '0%' : '9%', opacity: 1 }} transition={spring}>
          <small>Found</small>
          <strong>White earbuds</strong>
          <span>At the desk, tag 1042</span>
        </motion.div>
        <motion.div className="story-code" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: now === 2 ? 1 : 0, scale: now === 2 ? 1 : 0.9 }} transition={{ duration: 0.5, ease: EASE }}>
          <Icon name="check" size={20} />
          <span>Proved and approved. Pickup code <b>K7M2QX</b></span>
        </motion.div>
      </div>
      <figcaption>A sample story. Only the college ever sees both halves.</figcaption>
    </figure>
  );
};

export default ReturnStory;
