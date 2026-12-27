import { Link } from 'react-router-dom';
import { getMyRequests } from '../api/requests';
import Button from '../components/common/Button';
import EmptyState from '../components/common/EmptyState';
import Icon from '../components/common/Icon';
import LoadState from '../components/common/LoadState';
import PageHeader from '../components/common/PageHeader';
import StateBadge from '../components/common/StateBadge';
import { formatDate } from '../custody/format';
import { requestState, sortRequests } from '../custody/states';
import { useAuth } from '../hooks/useAuth';
import { useLiveUpdates } from '../hooks/useLiveUpdates';
import { useLoad } from '../hooks/useLoad';

/** The student's home page. */
const Requests = () => {
  const { user } = useAuth();
  const { data, error, loading, reload } = useLoad(getMyRequests);
  useLiveUpdates(() => void reload());
  const ask = <Link to="/ask"><Button icon={<Icon name="plus" size={16} />}>Ask about a lost item</Button></Link>;

  return (
    <main className="app-page">
      <section className="page-frame">
        <PageHeader kicker="My requests" title={`Hello, ${user?.name.split(' ')[0] ?? 'there'}`} subtitle="Everything you have asked the guard desk about, and what happens next." actions={ask} />
        <LoadState loading={loading} error={error} onRetry={() => void reload()}>
          {data?.length ? (
            <ul className="space-y-3">
              {sortRequests(data).map((request) => {
                const shown = requestState(request.state);
                return (
                  <li key={request.id}>
                    <Link to={`/requests/${request.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-slate-200 bg-white p-5 shadow-sm transition hover:border-slate-900">
                      <span className="min-w-0 flex-1 basis-60">
                        <strong className="block break-words text-slate-950">{request.title}</strong>
                        <span className="mt-1 block text-sm text-slate-500">Lost {formatDate(request.lost_on)} · {request.location}</span>
                        <span className="mt-2 block text-sm text-slate-700">{shown.message}</span>
                      </span>
                      <StateBadge {...shown} />
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState title="No requests yet" message="Lost something? Describe it and we will check the guard desk for you." action={ask} />
          )}
        </LoadState>
      </section>
    </main>
  );
};

export default Requests;
