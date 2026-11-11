import { HEAT_STOPS, NEUTRAL, scaleMax } from '../../campus/heat';
import { useTheme } from '../../hooks/useTheme';

/** What the colours mean: neutral for none, then cool to hot up to `max` reports. */
const HeatLegend = ({ max }: { max: number }) => {
  const { theme } = useTheme();
  const top = scaleMax(max);
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="sr-only">Colour scale: grey for no reports, yellow to red for 1 to {top} reports.</span>
      <span aria-hidden="true" className="inline-flex items-center gap-1.5">
        <span className="h-2.5 w-4 rounded-sm ring-1 ring-black/10" style={{ background: NEUTRAL[theme] }} />
        0
        <span className="h-2.5 w-24 rounded-sm ring-1 ring-black/10" style={{ background: `linear-gradient(to right, ${HEAT_STOPS.join(', ')})` }} />
        {top} reports
      </span>
    </span>
  );
};

export default HeatLegend;
