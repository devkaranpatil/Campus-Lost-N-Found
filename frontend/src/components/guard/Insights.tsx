import { useEffect, useState } from 'react';
import { getAnalyticsRequest } from '../../api/admin';
import type { HeatParams } from '../../api/campus';
import CampusExplorer from '../campus/CampusExplorer';
import AreaEditor from './AreaEditor';
import type { Analytics } from '../../types/admin';
import { getErrorMessage } from '../../utils/getErrorMessage';

const formatWeek = (value: string) =>
  new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' }).format(new Date(value));

const RankedList = ({ title, rows }: { title: string; rows: Analytics['hotSpots'] }) => {
  const max = Math.max(1, ...rows.map((row) => row.count));
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
      <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">{title}</h3>
      <div className="mt-4 space-y-3">
        {rows.length === 0 && <p className="text-sm text-slate-500">No reports yet.</p>}
        {rows.map((row) => (
          <div key={row.label} className="flex items-center gap-3 text-sm">
            <span className="w-32 shrink-0 truncate text-slate-600">{row.label}</span>
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
              <div className="h-full rounded-full bg-slate-900" style={{ width: `${Math.round((row.count / max) * 100)}%` }} />
            </div>
            <span className="w-8 shrink-0 text-right font-medium tabular-nums text-slate-900">{row.count}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

/** Return rate, time to return, hot spots and weekly volume for the guard desk. */
const Insights = () => {
  const [data, setData] = useState<Analytics | null>(null);
  const [error, setError] = useState('');
  const [mapView, setMapView] = useState<{ subject: 'ALL' | 'LOST' | 'FOUND' | 'RETURNED' | 'ARCHIVED'; days: number }>({ subject: 'ALL', days: 90 });
  // Bumped when areas change, so the campus model reloads its structure.
  const [campusVersion, setCampusVersion] = useState(0);
  const heat: HeatParams = {
    type: mapView.subject === 'LOST' || mapView.subject === 'FOUND' ? mapView.subject : '',
    status: mapView.subject === 'RETURNED' || mapView.subject === 'ARCHIVED' ? mapView.subject : 'ALL',
    days: mapView.days,
  };

  useEffect(() => {
    getAnalyticsRequest()
      .then(setData)
      .catch((err) => setError(getErrorMessage(err, 'Could not load insights')));
  }, []);

  if (error) return <p className="mt-6 text-sm text-red-600">{error}</p>;
  if (!data) return <div className="mt-6 h-64 animate-pulse rounded-lg border border-slate-200 bg-white" />;

  const tiles = [
    { label: 'Reports', value: String(data.total) },
    { label: 'Returned', value: String(data.returned) },
    { label: 'Return rate', value: `${data.returnRate}%` },
    { label: 'Median days to return', value: data.medianDaysToReturn === null ? '—' : String(data.medianDaysToReturn) },
  ];

  return (
    <div className="mt-6 space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {tiles.map((tile) => (
          <div key={tile.label} className="rounded-lg border border-slate-200 bg-white p-4 text-center shadow-sm">
            <p className="text-2xl font-semibold tabular-nums text-slate-950">{tile.value}</p>
            <p className="mt-1 text-xs font-medium uppercase tracking-wide text-slate-500">{tile.label}</p>
          </div>
        ))}
      </div>
      <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Campus heat map</h3>
          <div className="flex flex-wrap gap-2">
            <select aria-label="Reports to show" value={mapView.subject} onChange={(event) => setMapView((current) => ({ ...current, subject: event.target.value as typeof current.subject }))} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm">
              <option value="ALL">All reports</option>
              <option value="LOST">Lost reports</option>
              <option value="FOUND">Found reports</option>
              <option value="RETURNED">Returned items</option>
              <option value="ARCHIVED">Archived items</option>
            </select>
            <select aria-label="Time period" value={mapView.days} onChange={(event) => setMapView((current) => ({ ...current, days: Number(event.target.value) }))} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm">
              <option value={30}>Last 30 days</option>
              <option value={90}>Last 90 days</option>
              <option value={365}>Last year</option>
              <option value={0}>All time</option>
            </select>
          </div>
        </div>
        <div className="mt-4">
          <CampusExplorer
            key={campusVersion}
            mode="guard"
            heat={heat}
            caption="Every report in the chosen period. Use it to plan patrols and where to put notices."
          />
        </div>
      </div>
      <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Areas on each floor</h3>
        <p className="mt-1 text-sm text-slate-600">
          Name the rooms and spots people can pick when they report an item. Retired areas stay on old reports.
        </p>
        <AreaEditor onChanged={() => setCampusVersion((version) => version + 1)} />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <RankedList title="Hot spots" rows={data.hotSpots} />
        <RankedList title="Top categories" rows={data.topCategories} />
      </div>
      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-sm">
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <caption className="px-4 pt-4 text-left text-sm font-semibold uppercase tracking-wide text-slate-500">Last 8 weeks</caption>
          <thead className="text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
            <tr><th className="px-4 py-3">Week of</th><th className="px-4 py-3 text-right">Lost reports</th><th className="px-4 py-3 text-right">Found reports</th><th className="px-4 py-3 text-right">Returned</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100 tabular-nums">
            {data.weekly.map((week) => (
              <tr key={week.weekStart}>
                <td className="px-4 py-2 text-slate-700">{formatWeek(week.weekStart)}</td>
                <td className="px-4 py-2 text-right text-slate-900">{week.lost}</td>
                <td className="px-4 py-2 text-right text-slate-900">{week.found}</td>
                <td className="px-4 py-2 text-right text-slate-900">{week.returned}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default Insights;
