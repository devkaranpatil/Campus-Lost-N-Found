import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import {
  deleteItemRequest,
  getAllItemsRequest,
  markItemReturnedRequest,
} from '../api/items';
import {
  getAdminReportsRequest,
  getAdminStatsRequest,
  resolveReportRequest,
  type AdminStats,
} from '../api/moderation';
import { markAtDeskRequest } from '../api/admin';
import Button from '../components/common/Button';
import ActivityLog from '../components/guard/ActivityLog';
import Insights from '../components/guard/Insights';
import PickupDesk from '../components/guard/PickupDesk';
import PeopleManager from '../components/guard/PeopleManager';
import UnclaimedItems from '../components/guard/UnclaimedItems';
import StatusBadge from '../components/items/StatusBadge';
import { buildingOfLabel } from '../campus/selection';
import { useAuth } from '../hooks/useAuth';
import type { ModerationReport } from '../types/moderation';
import { REPORT_REASON_LABELS } from '../types/moderation';
import type { Item, ItemStatus } from '../types/item';
import { getErrorMessage } from '../utils/getErrorMessage';

type GuardTab = 'ALL' | 'OPEN' | 'CLAIMED' | 'RETURNED' | 'ARCHIVED';
type AdminSection = 'ITEMS' | 'REPORTS' | 'PICKUP' | 'UNCLAIMED' | 'PEOPLE' | 'INSIGHTS' | 'ACTIVITY';

const tabs: GuardTab[] = ['ALL', 'OPEN', 'CLAIMED', 'RETURNED', 'ARCHIVED'];

const sectionLabels: Record<AdminSection, string> = {
  ITEMS: 'Item operations',
  REPORTS: 'Reported posts',
  PICKUP: 'Pickup desk',
  UNCLAIMED: 'Unclaimed items',
  PEOPLE: 'People',
  INSIGHTS: 'Insights',
  ACTIVITY: 'Activity log',
};

const formatDate = (value?: string) => {
  if (!value) return 'Not recorded';
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(value));
};

const statusForFilter = (tab: GuardTab): ItemStatus | '' =>
  tab === 'ALL' ? '' : tab;

const GuardDashboard = () => {
  const { user, loading: authLoading } = useAuth();
  const [section, setSection] = useState<AdminSection>('ITEMS');

  const [items, setItems] = useState<Item[]>([]);
  const [activeTab, setActiveTab] = useState<GuardTab>('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [mutatingId, setMutatingId] = useState('');

  const [stats, setStats] = useState<AdminStats | null>(null);

  const [reports, setReports] = useState<ModerationReport[]>([]);
  const [reportsLoading, setReportsLoading] = useState(true);
  const [reportsError, setReportsError] = useState('');
  const [decidingReportId, setDecidingReportId] = useState('');

  const loadedInitial = useRef(false);

  const loadItems = async () => {
    setError('');
    setLoading(true);
    try {
      setItems(await getAllItemsRequest());
    } catch (err) {
      setError(getErrorMessage(err, 'Could not load guard dashboard'));
    } finally {
      setLoading(false);
    }
  };

  const loadStats = async () => {
    try {
      setStats(await getAdminStatsRequest());
    } catch {
      // Non-critical - the header stat strip just won't render.
    }
  };

  const loadReports = async () => {
    setReportsError('');
    setReportsLoading(true);
    try {
      setReports(await getAdminReportsRequest('PENDING'));
    } catch (err) {
      setReportsError(getErrorMessage(err, 'Could not load reports'));
    } finally {
      setReportsLoading(false);
    }
  };

  useEffect(() => {
    if (loadedInitial.current) return;

    loadedInitial.current = true;
    void loadItems();
    void loadStats();
    void loadReports();
  }, []);

  const filteredItems = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();
    const status = statusForFilter(activeTab);

    return items.filter((item) => {
      const matchesStatus = !status || item.status === status;
      const matchesSearch =
        !normalizedSearch ||
        [item.title, item.description, item.category, item.location]
          .join(' ')
          .toLowerCase()
          .includes(normalizedSearch);

      return matchesStatus && matchesSearch;
    });
  }, [activeTab, items, search]);

  const locationBreakdown = useMemo(() => {
    const counts = new Map<string, number>();
    items.forEach((item) => {
      // Labels read "A2 building, 1st floor, Library"; count by the building part.
      const place = buildingOfLabel(item.location);
      counts.set(place, (counts.get(place) || 0) + 1);
    });
    const max = Math.max(1, ...counts.values());
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([location, count]) => ({ location, count, pct: Math.round((count / max) * 100) }));
  }, [items]);

  const countFor = (tab: GuardTab) => {
    const status = statusForFilter(tab);
    return status ? items.filter((item) => item.status === status).length : items.length;
  };

  const handleDelete = async (item: Item) => {
    if (!window.confirm(`Delete "${item.title}"?`)) return;

    setMutatingId(item._id);
    setError('');
    try {
      await deleteItemRequest(item._id);
      setItems((current) =>
        current.filter((currentItem) => currentItem._id !== item._id)
      );
    } catch (err) {
      setError(getErrorMessage(err, 'Could not delete item'));
    } finally {
      setMutatingId('');
    }
  };

  const handleReturned = async (item: Item) => {
    setMutatingId(item._id);
    setError('');
    try {
      const updatedItem = await markItemReturnedRequest(item._id, {
        name: item.claimedBy?.studentName || 'Returned student',
        studentId: item.claimedBy?.rollNumber,
        phone: item.claimedBy?.contactNumber,
      });
      setItems((current) =>
        current.map((currentItem) =>
          currentItem._id === updatedItem._id ? updatedItem : currentItem
        )
      );
    } catch (err) {
      setError(getErrorMessage(err, 'Could not mark item returned'));
    } finally {
      setMutatingId('');
    }
  };

  const handleAtDesk = async (item: Item) => {
    setMutatingId(item._id);
    setError('');
    try {
      const updated = await markAtDeskRequest(item._id);
      setItems((current) =>
        current.map((currentItem) =>
          currentItem._id === updated._id ? { ...currentItem, custody: updated.custody, deskReceivedAt: updated.deskReceivedAt } : currentItem
        )
      );
    } catch (err) {
      setError(getErrorMessage(err, 'Could not record the item at the desk'));
    } finally {
      setMutatingId('');
    }
  };

  const handleDismissReport = async (report: ModerationReport) => {
    setDecidingReportId(report._id);
    setReportsError('');
    try {
      await resolveReportRequest(report._id, { action: 'DISMISS' });
      setReports((current) => current.filter((r) => r._id !== report._id));
      void loadStats();
    } catch (err) {
      setReportsError(getErrorMessage(err, 'Could not dismiss report'));
    } finally {
      setDecidingReportId('');
    }
  };

  const handleRemovePost = async (report: ModerationReport) => {
    if (
      !window.confirm(
        'Delete the reported post? This also resolves any other pending reports on it.'
      )
    ) {
      return;
    }

    setDecidingReportId(report._id);
    setReportsError('');
    try {
      await resolveReportRequest(report._id, {
        action: 'RESOLVE',
        deleteItem: true,
      });
      setReports((current) => current.filter((r) => r._id !== report._id));
      void loadStats();
      void loadItems();
    } catch (err) {
      setReportsError(getErrorMessage(err, 'Could not remove post'));
    } finally {
      setDecidingReportId('');
    }
  };

  if (authLoading) {
    return (
      <main className="min-h-[calc(100vh-73px)] bg-slate-50 px-6 py-10">
        <div className="mx-auto h-96 max-w-6xl animate-pulse rounded-lg bg-white" />
      </main>
    );
  }

  if (user?.role !== 'ADMIN') {
    return <Navigate to="/dashboard" replace />;
  }

  return (
    <main className="min-h-[calc(100vh-73px)] bg-slate-50">
      <section className="mx-auto max-w-6xl px-6 py-10">
        <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
          <div>
            <p className="page-kicker">
              Guard desk
            </p>
            <h1 className="page-title">
              Guard dashboard
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              Review campus reports, handle claimed items, and moderate flagged posts.
            </p>
          </div>

          <Link to="/report/found">
            <Button>Add found item</Button>
          </Link>
        </div>

        {stats && (
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
            {[
              { label: 'Open', value: stats.items.open },
              { label: 'Claimed', value: stats.items.claimed },
              { label: 'Returned', value: stats.items.returned },
              { label: 'Archived', value: stats.items.archived },
              { label: 'Pending reports', value: stats.pendingReports },
            ].map((stat) => (
              <div
                key={stat.label}
                className="rounded-lg border border-slate-200 bg-white p-4 text-center shadow-sm"
              >
                <p className="text-2xl font-semibold text-slate-950">
                  {stat.value}
                </p>
                <p className="mt-1 text-xs font-medium uppercase tracking-wide text-slate-500">
                  {stat.label}
                </p>
              </div>
            ))}
          </div>
        )}

        {!loading && locationBreakdown.length > 0 && (
          <div className="mt-8 rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-xl text-slate-950">
              Reports by location
            </h2>
            <div className="mt-4 space-y-3">
              {locationBreakdown.map((row) => (
                <div key={row.location} className="flex items-center gap-3 text-sm">
                  <span className="w-32 shrink-0 truncate text-slate-600">{row.location}</span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-slate-900"
                      style={{ width: `${row.pct}%` }}
                    />
                  </div>
                  <span className="w-6 shrink-0 text-right font-medium text-slate-900">{row.count}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="mt-8 flex flex-wrap gap-2" role="tablist" aria-label="Guard desk sections">
          {(Object.keys(sectionLabels) as AdminSection[]).map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={section === key}
              onClick={() => setSection(key)}
              className={`rounded-full px-4 py-1.5 text-sm font-medium ring-1 ring-inset transition ${
                section === key
                  ? 'bg-slate-900 text-white ring-slate-900'
                  : 'bg-white text-slate-600 ring-slate-300 hover:bg-slate-50'
              }`}
            >
              {sectionLabels[key]}
              {key === 'REPORTS' && reports.length > 0 ? ` (${reports.length})` : ''}
            </button>
          ))}
        </div>

        {section === 'ITEMS' ? (
          <>
            <div className="mt-6 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                  {tabs.map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setActiveTab(tab)}
                      className={`rounded-lg px-4 py-2 text-sm font-semibold ring-1 transition ${
                        activeTab === tab
                          ? 'bg-slate-900 text-white ring-slate-900'
                          : 'bg-white text-slate-700 ring-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {tab.charAt(0) + tab.slice(1).toLowerCase()} ({countFor(tab)})
                    </button>
                  ))}
                </div>

                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search item, category, location"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-900 focus:ring-1 focus:ring-slate-900 lg:max-w-sm"
                />
              </div>
            </div>

            {error && <p className="mt-6 text-sm text-red-600">{error}</p>}

            <div className="mt-6 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
              {loading ? (
                <div className="h-72 animate-pulse bg-white" />
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-slate-200 text-sm">
                    <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-4 py-3">Item</th>
                        <th className="px-4 py-3">Location</th>
                        <th className="px-4 py-3">Claim</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredItems.map((item) => (
                        <tr key={item._id} className="align-top">
                          <td className="px-4 py-4">
                            <div className="flex gap-3">
                              {item.image?.url ? (
                                <img
                                  src={item.image.url}
                                  alt={item.title}
                                  className="h-16 w-16 rounded-lg object-cover"
                                  loading="lazy"
                                />
                              ) : (
                                <div className="h-16 w-16 rounded-lg bg-slate-100" />
                              )}
                              <div>
                                <Link
                                  to={`/items/${item._id}`}
                                  className="font-semibold text-slate-950 hover:underline"
                                >
                                  {item.title}
                                </Link>
                                <p className="mt-1 text-slate-500">{item.category}</p>
                                <p className="mt-1 text-xs text-slate-400">
                                  {formatDate(item.itemDate)}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-4 text-slate-700">{item.location}</td>
                          <td className="px-4 py-4 text-slate-700">
                            {item.claimedBy ? (
                              <>
                                <p className="font-medium">{item.claimedBy.studentName}</p>
                                <p className="text-slate-500">
                                  {item.claimedBy.rollNumber || 'No roll number'}
                                </p>
                                <p className="text-slate-500">
                                  {formatDate(item.claimedBy.claimedDate)}
                                </p>
                              </>
                            ) : (
                              <span className="text-slate-400">No claim</span>
                            )}
                          </td>
                          <td className="px-4 py-4">
                            <div className="flex flex-wrap gap-2">
                              <StatusBadge type={item.type} />
                              <StatusBadge status={item.status} />
                              {item.custody === 'AT_DESK' && <span className="status-badge status-badge--open">At desk</span>}
                            </div>
                          </td>
                          <td className="px-4 py-4">
                            <div className="flex flex-wrap gap-2">
                              <Link to={`/items/${item._id}/edit`}>
                                <Button variant="secondary">Edit</Button>
                              </Link>
                              {item.type === 'FOUND' && item.custody !== 'AT_DESK' && (item.status === 'OPEN' || item.status === 'CLAIMED') && (
                                <Button
                                  type="button"
                                  variant="secondary"
                                  loading={mutatingId === item._id}
                                  onClick={() => void handleAtDesk(item)}
                                >
                                  Received at desk
                                </Button>
                              )}
                              {item.status === 'CLAIMED' && (
                                <Button
                                  type="button"
                                  loading={mutatingId === item._id}
                                  onClick={() => void handleReturned(item)}
                                >
                                  Returned
                                </Button>
                              )}
                              <Button
                                type="button"
                                variant="secondary"
                                loading={mutatingId === item._id}
                                onClick={() => void handleDelete(item)}
                                className="border-red-200 text-red-700 hover:bg-red-50"
                              >
                                Delete
                              </Button>
                            </div>
                          </td>
                        </tr>
                      ))}

                      {filteredItems.length === 0 && (
                        <tr>
                          <td colSpan={5} className="px-4 py-12 text-center text-slate-500">
                            No items match this view.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        ) : section === 'REPORTS' ? (
          <div className="mt-6">
            {reportsError && (
              <p className="mb-4 text-sm text-red-600">{reportsError}</p>
            )}

            {reportsLoading ? (
              <div className="h-40 animate-pulse rounded-lg border border-slate-200 bg-white" />
            ) : reports.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
                <h2 className="text-base font-semibold text-slate-900">
                  Nothing to review
                </h2>
                <p className="mx-auto mt-2 max-w-md text-sm text-slate-500">
                  No pending reports right now.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {reports.map((report) => {
                  const reportedItem =
                    typeof report.item === 'string' ? null : report.item;
                  const reporter =
                    typeof report.reportedBy === 'string' ? null : report.reportedBy;

                  return (
                    <div
                      key={report._id}
                      className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div>
                          <span className="rounded-full bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 ring-1 ring-inset ring-rose-200">
                            {REPORT_REASON_LABELS[report.reason]}
                          </span>
                          {reportedItem && (
                            <Link
                              to={`/items/${reportedItem._id}`}
                              className="mt-2 block font-semibold text-slate-950 hover:underline"
                            >
                              {reportedItem.title}
                            </Link>
                          )}
                          <p className="mt-1 text-xs text-slate-500">
                            Reported by {reporter?.name || 'a student'} on{' '}
                            {formatDate(report.createdAt)}
                          </p>
                          {report.details && (
                            <p className="mt-2 max-w-xl rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
                              {report.details}
                            </p>
                          )}
                        </div>

                        <div className="flex shrink-0 gap-2">
                          <Button
                            type="button"
                            variant="secondary"
                            loading={decidingReportId === report._id}
                            onClick={() => void handleDismissReport(report)}
                          >
                            Dismiss
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            loading={decidingReportId === report._id}
                            onClick={() => void handleRemovePost(report)}
                            className="border-red-200 text-red-700 hover:bg-red-50"
                          >
                            Remove post
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : section === 'PICKUP' ? (
          <PickupDesk onChanged={() => { void loadItems(); void loadStats(); }} />
        ) : section === 'UNCLAIMED' ? (
          <UnclaimedItems />
        ) : section === 'PEOPLE' ? (
          <PeopleManager />
        ) : section === 'INSIGHTS' ? (
          <Insights />
        ) : (
          <ActivityLog />
        )}
      </section>
    </main>
  );
};

export default GuardDashboard;
