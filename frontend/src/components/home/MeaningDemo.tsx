import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';

/** Pairs from supabase/tests/matching/pairs.ts, which the matching threshold was tuned on. */
const PAIRS = [
  { lost: 'Lost my AirPods', found: 'White earbuds charging case' },
  { lost: 'Brown wallet', found: 'Leather purse' },
  { lost: 'Geometry box', found: 'Metal compass box' },
  { lost: 'Bike key', found: 'Scooter key' },
];

const MeaningDemo = () => {
  const [picked, setPicked] = useState(0);
  return (
    <div className="meaning">
      <div className="meaning-options" role="group" aria-label="What a student wrote">
        {PAIRS.map((pair, index) => <button key={pair.lost} type="button" aria-pressed={index === picked} onClick={() => setPicked(index)}>{pair.lost}</button>)}
      </div>
      <p>The guard had written</p>
      <div className="meaning-found" aria-live="polite">
        <AnimatePresence mode="wait" initial={false}>
          <motion.strong key={picked} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} transition={{ duration: 0.2 }}>{PAIRS[picked].found}</motion.strong>
        </AnimatePresence>
      </div>
    </div>
  );
};

export default MeaningDemo;
