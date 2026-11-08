import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { motion, useMotionValue, useMotionValueEvent, useReducedMotion, useScroll, useSpring } from 'motion/react';

/**
 * Scroll-linked: the route from where an item was lost to its owner draws as
 * the visitor scrolls, the item travels along it, and each step lights up when
 * the item reaches it. Reduced motion shows the whole route at once.
 */
const LEG_ONE = 'M92 96 C 170 96, 190 286, 300 286';
const ROUTE = `${LEG_ONE} S 450 118, 520 118`;

const STOPS = [
  { x: 92, y: 96, place: 'Library' },
  { x: 300, y: 286, place: 'Guard desk' },
  { x: 520, y: 118, place: 'Hostel B' },
];

const STEPS = [
  { title: 'Report it', copy: 'Post what you lost or found in under a minute, with a photo and where you last saw it.' },
  { title: 'Get matched', copy: 'CampusFind compares new reports by meaning, not just keywords, and alerts the likely owner.' },
  { title: 'Prove it is yours', copy: 'Answer the question only the owner would know. The finder or guard accepts the claim.' },
  { title: 'Pick it up', copy: 'Show your pickup code at the guard desk. The report closes itself once it is handed over.' },
];

const ReturnJourney = () => {
  const reduceMotion = useReducedMotion();
  const sectionRef = useRef<HTMLElement>(null);
  const pathRef = useRef<SVGPathElement>(null);
  const { scrollYProgress } = useScroll({ target: sectionRef, offset: ['start start', 'end end'] });
  const progress = useSpring(scrollYProgress, { stiffness: 140, damping: 30, restDelta: 0.001 });
  const cx = useMotionValue(STOPS[0].x);
  const cy = useMotionValue(STOPS[0].y);
  const [active, setActive] = useState(reduceMotion ? STEPS.length - 1 : 0);
  const [reached, setReached] = useState(0);
  // Where the guard desk falls along the route, as a share of its length.
  const [deskAt, setDeskAt] = useState(0.5);

  useLayoutEffect(() => {
    const full = pathRef.current;
    if (!full) return;
    const leg = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    leg.setAttribute('d', LEG_ONE);
    setDeskAt(leg.getTotalLength() / full.getTotalLength());
  }, []);

  const place = (value: number) => {
    const path = pathRef.current;
    if (!path) return;
    const point = path.getPointAtLength(Math.min(Math.max(value, 0), 1) * path.getTotalLength());
    cx.set(point.x);
    cy.set(point.y);
    // State only changes at step boundaries, so scrolling doesn't re-render every frame.
    setActive(Math.min(STEPS.length - 1, Math.floor(value * STEPS.length)));
    setReached([0, deskAt, 1].filter((at) => value >= at - 0.02).length);
  };

  useMotionValueEvent(progress, 'change', (value) => {
    if (!reduceMotion) place(value);
  });

  useEffect(() => {
    if (reduceMotion) place(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduceMotion]);

  return (
    <section ref={sectionRef} className={`journey ${reduceMotion ? 'journey--static' : ''}`} id="how-it-works" aria-labelledby="journey-title">
      <div className="journey-sticky">
        <div className="journey-copy">
          <h2 id="journey-title">From “I lost it” to “got it back”.</h2>
          <ol className="journey-steps">
            {STEPS.map((step, index) => (
              <li key={step.title} className={index === active ? 'is-active' : index < active ? 'is-done' : ''}>
                <span className="journey-step-dot" aria-hidden="true">{index + 1}</span>
                <div>
                  <strong>{step.title}</strong>
                  <p>{step.copy}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>

        <div className="journey-map" aria-hidden="true">
          <svg viewBox="0 0 600 380">
            <g className="journey-blocks">
              <rect x="40" y="52" width="110" height="88" rx="14" />
              <rect x="186" y="34" width="150" height="70" rx="14" />
              <rect x="372" y="200" width="96" height="120" rx="14" />
              <rect x="226" y="240" width="150" height="96" rx="14" />
              <rect x="460" y="66" width="110" height="104" rx="14" />
              <rect x="60" y="230" width="120" height="96" rx="14" />
            </g>
            <text className="journey-block-label" x="58" y="128">Library</text>
            <text className="journey-block-label" x="204" y="92">Main building</text>
            <text className="journey-block-label" x="78" y="314">Canteen</text>
            <text className="journey-block-label" x="244" y="324">Guard desk</text>
            <text className="journey-block-label" x="478" y="158">Hostel B</text>
            <text className="journey-block-label" x="388" y="308">Labs</text>

            <path className="journey-route-ghost" d={ROUTE} />
            <motion.path ref={pathRef} className="journey-route" d={ROUTE} style={{ pathLength: reduceMotion ? 1 : progress }} />

            {STOPS.map((stop, index) => (
              <g key={stop.place} className={`journey-stop ${index < reached ? 'is-reached' : ''}`}>
                <circle className="journey-stop-ring" cx={stop.x} cy={stop.y} r="15" />
                <circle className="journey-stop-core" cx={stop.x} cy={stop.y} r="6" />
              </g>
            ))}

            <motion.circle className="journey-item-halo" cx={cx} cy={cy} r="20" />
            <motion.circle className="journey-item" cx={cx} cy={cy} r="9" />
          </svg>
        </div>
      </div>
    </section>
  );
};

export default ReturnJourney;
