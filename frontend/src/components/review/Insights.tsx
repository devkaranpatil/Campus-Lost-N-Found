import { useEffect, useState } from 'react';
import { getInsights } from '../../api/review';
import type { HeatParams } from '../../api/campus';
import CampusExplorer from '../campus/CampusExplorer';
import type { Insights as Numbers } from '../../types/custody';
import { getErrorMessage } from '../../utils/getErrorMessage';

const formatWeek = (value: string) =>
  new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' }).format(new Date(value));

const RankedList = ({ title, rows }: { title: string; rows: Numbers['hot_spots'] }) => {
  const max = Math.max(1, ...rows.map((row) => row.count));
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
      <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">{title}</h3>
      <div className="mt-4 space-y-3">
        {rows.length === 0 && <p className="text-sm text-slate-500">Nothing logged yet.</p>}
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

/** Return rate, time to return, hot spots and weekly volume. */
const Insights = () => {
  const [data, setData] = useState<Numbers | null>(null);
  const [error, setError] = useState('');
  const [mapView, setMapView] = useState<{ subject: 'ALL' | 'LOST' | 'FOUND'; days: number }>({ subject: 'ALL', days: 90 });
  const heat: HeatParams = {
    type: mapView.subject === 'ALL' ? '' : mapView.subject,
    status: 'ALL',
    days: mapView.days,
  };

  useEffect(() => {
    getInsights()
      .then(setData)
      .catch((err) => setError(getErrorMessage(err, 'Could not load insights')));
  }, []);

  if (error) return <p className="mt-6 text-sm text-red-600">{error}</p>;
  if (!data) return <div className="mt-6 h-64 animate-pulse rounded-lg border border-slate-200 bg-white" />;

  const tiles = [
    { label: 'At the desk now', value: String(data.at_desk) },
    { label: 'Handed over', value: `${data.returned} of ${data.items}` },
    { label: 'Requests', value: String(data.requests) },
    { label: 'Median days to return', value: data.median_days_to_return === null ? 'None yet' : String(data.median_days_to_return) },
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
            <select aria-label="What to show" value={mapView.subject} onChange={(event) => setMapView((current) => ({ ...current, subject: event.target.value as typeof current.subject }))} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm">
              <option value="ALL">Lost and found</option>
              <option value="LOST">Where things are lost</option>
              <option value="FOUND">Where items are found</option>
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
            heat={heat}
            caption="Students' lost requests and items handed in. Use it to plan patrols and where to put notices."
          />
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <RankedList title="Where items are found" rows={data.hot_spots} />
        <RankedList title="Top categories" rows={data.top_categories} />
      </div>
      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-sm">
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <caption className="px-4 pt-4 text-left text-sm font-semibold uppercase tracking-wide text-slate-500">Last 8 weeks</caption>
          <thead className="text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
            <tr><th className="px-4 py-3">Week of</th><th className="px-4 py-3 text-right">Requests</th><th className="px-4 py-3 text-right">Items logged</th><th className="px-4 py-3 text-right">Handed over</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100 tabular-nums">
            {data.weekly.map((week) => (
              <tr key={week.week_start}>
                <td className="px-4 py-2 text-slate-700">{formatWeek(week.week_start)}</td>
                <td className="px-4 py-2 text-right text-slate-900">{week.requests}</td>
                <td className="px-4 py-2 text-right text-slate-900">{week.items}</td>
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
