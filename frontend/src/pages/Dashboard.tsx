import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { getIncomingClaimsRequest, getMyClaimsRequest, withdrawClaimRequest } from '../api/claims';
import { deleteItemRequest, getMyItemsRequest } from '../api/items';
import Button from '../components/common/Button';
import EmptyState from '../components/common/EmptyState';
import Icon from '../components/common/Icon';
import ItemCard from '../components/items/ItemCard';
import StatusBadge from '../components/items/StatusBadge';
import { useAuth } from '../hooks/useAuth';
import type { Claim } from '../types/claim';
import type { Item, ItemStatus } from '../types/item';
import { getErrorMessage } from '../utils/getErrorMessage';

const STATUS_TABS: { label: string; value: ItemStatus | 'ALL' }[] = [
  { label: 'All reports', value: 'ALL' },
  { label: 'Open', value: 'OPEN' },
  { label: 'Claimed', value: 'CLAIMED' },
  { label: 'Returned', value: 'RETURNED' },
];

const formatDate = (value: string) => new Intl.DateTimeFormat('en-IN', {
  day: 'numeric', month: 'short', year: 'numeric',
}).format(new Date(value));

const Dashboard = () => {
  const { user } = useAuth();
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusFilter, setStatusFilter] = useState<ItemStatus | 'ALL'>('ALL');
  const loadedInitialItems = useRef(false);
  const [myClaims, setMyClaims] = useState<Claim[]>([]);
  const [claimsLoading, setClaimsLoading] = useState(true);
  const [claimsError, setClaimsError] = useState('');
  const [withdrawingId, setWithdrawingId] = useState('');
  const [incoming, setIncoming] = useState<Claim[]>([]);

  const loadItems = async () => {
    setError('');
    setLoading(true);
    try { setItems(await getMyItemsRequest()); }
    catch (err) { setError(getErrorMessage(err, 'Could not load your reports')); }
    finally { setLoading(false); }
  };

  const loadMyClaims = async () => {
    setClaimsError('');
    setClaimsLoading(true);
    try {
      const [mine, onMyReports] = await Promise.all([getMyClaimsRequest(), getIncomingClaimsRequest()]);
      setMyClaims(mine);
      setIncoming(onMyReports);
    }
    catch (err) { setClaimsError(getErrorMessage(err, 'Could not load your claims')); }
    finally { setClaimsLoading(false); }
  };

  useEffect(() => {
    if (loadedInitialItems.current) return;
    loadedInitialItems.current = true;
    void loadItems();
    void loadMyClaims();
  }, []);

  const handleDelete = async (item: Item) => {
    if (!window.confirm(`Delete "${item.title}"?`)) return;
    try {
      await deleteItemRequest(item._id);
      setItems((current) => current.filter((currentItem) => currentItem._id !== item._id));
    } catch (err) {
      setError(getErrorMessage(err, 'Could not delete report'));
    }
  };

  const handleWithdraw = async (claim: Claim) => {
    if (!window.confirm('Withdraw this claim?')) return;
    setWithdrawingId(claim._id);
    try {
      await withdrawClaimRequest(claim._id);
      setMyClaims((current) => current.map((entry) => entry._id === claim._id ? { ...entry, status: 'WITHDRAWN' } : entry));
    } catch (err) {
      setClaimsError(getErrorMessage(err, 'Could not withdraw claim'));
    } finally {
      setWithdrawingId('');
    }
  };

  const visibleItems = statusFilter === 'ALL' ? items : items.filter((item) => item.status === statusFilter);
  const statusCounts = items.reduce<Record<string, number>>((counts, item) => {
    counts[item.status] = (counts[item.status] || 0) + 1;
    return counts;
  }, {});
  const activeClaims = myClaims.filter((claim) => ['PENDING', 'ACCEPTED'].includes(claim.status));
  const pastClaims = myClaims.filter((claim) => ['REJECTED', 'WITHDRAWN'].includes(claim.status));
  const firstName = user?.name.split(' ')[0] || 'there';

  return (
    <main className="app-page dashboard-page">
      <section className="page-frame">
        <header className="page-hero dashboard-hero">
          <div>
            <p className="page-kicker">Your campus desk</p>
            <h1 className="page-title">Good to see you, {firstName}.</h1>
            <p className="page-subtitle">Keep an eye on your reports, see what has been claimed, and close the loop when something gets home.</p>
          </div>
          <div className="page-actions">
            <Link to="/report/lost"><Button variant="secondary" icon={<Icon name="search" size={16} />}>Report lost</Button></Link>
            <Link to="/report/found"><Button icon={<Icon name="plus" size={16} />}>Report found</Button></Link>
          </div>
        </header>

        <div className="dashboard-metrics">
          <div className="metric-card metric-card--brand"><span className="metric-icon"><Icon name="file" size={19} /></span><span><small>Reports on the desk</small><strong>{items.length}</strong><em>All your posts</em></span></div>
          <div className="metric-card metric-card--teal"><span className="metric-icon"><Icon name="sparkle" size={19} /></span><span><small>Still open</small><strong>{statusCounts.OPEN || 0}</strong><em>Waiting for a match</em></span></div>
          <div className="metric-card metric-card--amber"><span className="metric-icon"><Icon name="clipboard" size={19} /></span><span><small>Claims to review</small><strong>{incoming.length}</strong><em>{incoming.length ? 'Someone asked about your report' : `${activeClaims.length} of yours in progress`}</em></span></div>
          <Link to="/notifications" className="metric-card metric-card--dark"><span className="metric-icon"><Icon name="bell" size={19} /></span><span><small>Keep looking</small><strong>Alerts</strong><em>View your likely matches <Icon name="arrow-right" size={12} /></em></span></Link>
        </div>

        {error && <p className="app-error" role="alert">{error}</p>}

        <section className="dashboard-section">
          <div className="dashboard-section-head">
            <div><p className="section-eyebrow">Your posts</p><h2>Reports you are tracking</h2></div>
            <div className="status-tabs" aria-label="Filter your reports">
              {STATUS_TABS.map((tab) => {
                const count = tab.value === 'ALL' ? items.length : statusCounts[tab.value] || 0;
                return <button key={tab.value} type="button" onClick={() => setStatusFilter(tab.value)} className={statusFilter === tab.value ? 'status-tab status-tab--active' : 'status-tab'}>{tab.label}<span>{count}</span></button>;
              })}
            </div>
          </div>

          <div className="dashboard-report-area">
            {loading ? (
              <div className="load-grid">{Array.from({ length: 3 }).map((_, index) => <div key={index} className="load-card" />)}</div>
            ) : visibleItems.length > 0 ? (
              <div className="item-grid dashboard-item-grid">
                {visibleItems.map((item) => (
                  <div key={item._id} className="my-report-card">
                    <ItemCard item={item} />
                    <div className="my-report-actions">
                      <Link to={`/items/${item._id}/edit`}><Button variant="secondary" icon={<Icon name="file" size={14} />}>Edit</Button></Link>
                      <Link to={`/items/${item._id}/manage`}><Button variant="quiet">Manage</Button></Link>
                      <Button type="button" variant="quiet" onClick={() => void handleDelete(item)} className="button-danger">Delete</Button>
                    </div>
                  </div>
                ))}
              </div>
            ) : items.length === 0 ? (
              <EmptyState title="Your desk is empty" message="Create a lost or found report and your activity will live here." action={<Link to="/report/lost"><Button icon={<Icon name="plus" size={16} />}>Create your first report</Button></Link>} />
            ) : (
              <EmptyState title="No reports in this view" message="Choose another status to see the rest of your reports." />
            )}
          </div>
        </section>

        {incoming.length > 0 && (
          <section className="dashboard-section dashboard-claims-section">
            <div className="dashboard-section-head">
              <div><p className="section-eyebrow">Waiting on you</p><h2>Claims on your reports</h2><p>Check each answer, then accept the right person or turn the claim down.</p></div>
            </div>
            <div className="claim-summary-list">
              {incoming.map((claim) => {
                const claimItem = typeof claim.item === 'object' ? claim.item : null;
                return (
                  <article key={claim._id} className="claim-summary-card">
                    <span className="claim-summary-icon"><Icon name="user" size={18} /></span>
                    <div className="claim-summary-copy">
                      <div><StatusBadge claim={claim.status} /></div>
                      <h3>{claim.studentName} wants {claimItem?.title || 'your report'}</h3>
                      <p>Asked {formatDate(claim.createdAt)}{claim.message ? ` · “${claim.message}”` : ''}</p>
                    </div>
                    <div className="claim-summary-actions">
                      {claimItem && <Link to={`/items/${claimItem._id}/manage`}><Button>Review claim</Button></Link>}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )}

        <section className="dashboard-section dashboard-claims-section">
          <div className="dashboard-section-head">
            <div><p className="section-eyebrow">Requests you have made</p><h2>Claims in motion</h2><p>Track every request and withdraw one while it is still pending.</p></div>
            <Link className="text-link" to="/claims">View every claim <Icon name="arrow-right" size={15} /></Link>
          </div>

          {claimsError && <p className="app-error" role="alert">{claimsError}</p>}
          {claimsLoading ? (
            <div className="claims-loading" />
          ) : myClaims.length === 0 ? (
            <EmptyState title="No claims yet" message="When you ask to claim an item, the request and its progress show up here." action={<Link to="/browse"><Button variant="secondary">Explore reports</Button></Link>} />
          ) : (
            <div className="claim-summary-list">
              {[...activeClaims, ...pastClaims].map((claim) => {
                const claimItem = typeof claim.item === 'string' ? null : claim.item;
                return (
                  <article key={claim._id} className="claim-summary-card">
                    <span className="claim-summary-icon"><Icon name={claim.status === 'PENDING' ? 'clipboard' : claim.status === 'ACCEPTED' ? 'check' : 'file'} size={18} /></span>
                    <div className="claim-summary-copy">
                      <div><StatusBadge claim={claim.status} /></div>
                      <h3>{claimItem?.title || 'Report no longer available'}</h3>
                      <p>Submitted {formatDate(claim.createdAt)}{claim.decisionNote ? ` · ${claim.decisionNote}` : ''}</p>
                    </div>
                    <div className="claim-summary-actions">
                      {claimItem && <Link to={`/items/${claimItem._id}`}><Button variant="secondary">View</Button></Link>}
                      {claim.status === 'PENDING' && <Button type="button" variant="quiet" loading={withdrawingId === claim._id} onClick={() => void handleWithdraw(claim)} className="button-danger">Withdraw</Button>}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </section>
    </main>
  );
};

export default Dashboard;
