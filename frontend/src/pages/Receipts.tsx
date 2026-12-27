import { getMyReceipts } from '../api/requests';
import EmptyState from '../components/common/EmptyState';
import LoadState from '../components/common/LoadState';
import PageHeader from '../components/common/PageHeader';
import Panel from '../components/common/Panel';
import ReceiptCheck from '../components/requests/ReceiptCheck';
import { formatDateTime } from '../custody/format';
import { useLoad } from '../hooks/useLoad';

/** Items this student handed in. */
const Receipts = () => {
  const { data, error, loading, reload } = useLoad(getMyReceipts);
  return (
    <main className="app-page">
      <section className="page-frame max-w-4xl">
        <PageHeader kicker="My receipts" title="Items you handed in" subtitle="Found something? Take it to the guard desk and always ask for a receipt. Give your account email and it appears here." />
        <LoadState loading={loading} error={error} onRetry={() => void reload()}>
          {data?.length ? (
            <ul className="space-y-3">
              {data.map((receipt) => (
                <li key={receipt.code} className="flex flex-wrap items-center gap-4 rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
                  <span className="font-mono text-lg font-semibold tracking-widest text-slate-950">{receipt.code}</span>
                  <span className="min-w-0 flex-1 text-sm text-slate-600">{receipt.category} · {formatDateTime(receipt.logged_at)}</span>
                  <span className={`status-badge status-badge--${receipt.status === 'Held' ? 'open' : 'returned'}`}>{receipt.status}</span>
                </li>
              ))}
            </ul>
          ) : <EmptyState icon="clipboard" title="No receipts yet" message="Receipts from the guard desk appear here when you give your account email." />}
        </LoadState>
        <Panel title="Check another receipt" className="mt-6"><ReceiptCheck /></Panel>
      </section>
    </main>
  );
};

export default Receipts;
