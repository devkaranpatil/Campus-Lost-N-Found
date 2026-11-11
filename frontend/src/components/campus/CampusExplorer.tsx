import { Component, Suspense, lazy, useEffect, useMemo, useState, type ReactNode } from 'react';
import { getCampusHeatRequest, type HeatParams } from '../../api/campus';
import { buildHeatIndex } from '../../campus/heat';
import { reportCount } from '../../campus/selection';
import { useCampusStructure } from '../../hooks/useCampusStructure';
import { useTheme } from '../../hooks/useTheme';
import type { HeatRow, PlaceSelection } from '../../types/campus';
import { getErrorMessage } from '../../utils/getErrorMessage';
import Button from '../common/Button';
import CampusList from './CampusList';
import HeatLegend from './HeatLegend';
import PlacePanel from './PlacePanel';

// three.js is large, so it is fetched only when a campus map is first opened.
const CampusScene = lazy(() => import('./CampusScene'));

const supportsWebGL = () => {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  } catch {
    return false;
  }
};

/** Shows `fallback` if the scene's code fails to load or the scene throws. */
class SceneBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

const SceneNotice = () => (
  <div
    data-testid="campus-scene-fallback"
    className="flex min-h-40 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-600"
  >
    The 3D model can't be shown on this device. Use the list of places to explore the campus.
  </div>
);

interface CampusExplorerProps {
  /** public: item cards. guard: compact rows with status. */
  mode: 'public' | 'guard';
  /** Which reports to count. The reports listed for a place use the same filters. */
  heat: HeatParams;
  caption?: string;
}

/** The campus by report count: pick a building, a floor, an area, and see the reports there. */
const CampusExplorer = ({ mode, heat, caption }: CampusExplorerProps) => {
  const { buildings, loading: structureLoading, error: structureError, reload } = useCampusStructure();
  const [rows, setRows] = useState<HeatRow[]>([]);
  const [heatError, setHeatError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [selection, setSelection] = useState<PlaceSelection>({ kind: 'campus' });
  const { theme } = useTheme();
  const [webgl] = useState(supportsWebGL);
  const [reducedMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const { type, status, days } = heat;

  useEffect(() => {
    let cancelled = false;
    setHeatError('');
    getCampusHeatRequest({ type, status, days })
      .then((next) => {
        if (!cancelled) setRows(next);
      })
      .catch((err) => {
        if (cancelled) return;
        setRows([]);
        setHeatError(getErrorMessage(err, 'Could not load the campus report counts'));
      });
    return () => {
      cancelled = true;
    };
  }, [type, status, days, attempt]);

  const index = useMemo(() => buildHeatIndex(rows), [rows]);
  const filters = useMemo(
    () => ({
      type: type || ('' as const),
      status: status && status !== 'ALL' ? status : ('' as const),
      createdSince: days ? new Date(Date.now() - days * 86_400_000).toISOString() : undefined,
    }),
    [type, status, days]
  );

  const error = structureError || heatError;
  if (error) {
    return (
      <div className="app-error flex flex-wrap items-center justify-between gap-3" role="alert">
        <span>{error}</span>
        <Button
          variant="secondary"
          onClick={() => {
            if (structureError) void reload();
            setAttempt((count) => count + 1);
          }}
        >
          Try again
        </Button>
      </div>
    );
  }
  if (structureLoading) {
    return <div className="h-64 animate-pulse rounded-lg border border-slate-200 bg-white" aria-label="Loading the campus" />;
  }

  return (
    <div>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        {webgl ? (
          <SceneBoundary fallback={<SceneNotice />}>
            <Suspense fallback={<div className="animate-pulse rounded-lg border border-slate-200 bg-white" style={{ height: 'min(62vh, 520px)' }} aria-label="Loading the 3D model" />}>
              <CampusScene
                buildings={buildings}
                index={index}
                selection={selection}
                onSelect={setSelection}
                theme={theme}
                reducedMotion={reducedMotion}
              />
            </Suspense>
          </SceneBoundary>
        ) : (
          <SceneNotice />
        )}
        <CampusList buildings={buildings} index={index} selection={selection} onSelect={setSelection} />
      </div>
      <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
        {caption && <span>{caption}</span>}
        <HeatLegend max={index.maxBuilding} />
        {index.unplaced.total > 0 && <span>{reportCount(index.unplaced.total)} from before the campus model are not placed yet.</span>}
      </p>
      <PlacePanel mode={mode} selection={selection} buildings={buildings} index={index} filters={filters} />
    </div>
  );
};

export default CampusExplorer;
