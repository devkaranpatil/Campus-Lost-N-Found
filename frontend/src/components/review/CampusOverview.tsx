import { lazy, Suspense } from 'react';
import Panel from '../common/Panel';
import AreaEditor from './AreaEditor';

const Insights = lazy(() => import('./Insights'));

/** Numbers, the campus model and the list of areas. */
const CampusOverview = () => (
  <>
    <Suspense fallback={<div className="h-64 animate-pulse rounded-lg border border-slate-200 bg-white" role="status" aria-label="Loading" />}><Insights /></Suspense>
    <Panel title="Areas on each floor" note="Rooms and spots people can choose when they ask about or log an item." className="mt-6"><AreaEditor /></Panel>
  </>
);

export default CampusOverview;
