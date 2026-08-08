/**
 * Frontend page component rendered by the application router.
 *
 * File: frontend/src/pages/ManageReport.tsx
 */

import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { acceptClaimRequest, getClaimsForItemRequest, rejectClaimRequest } from '../api/claims';
import { deleteItemRequest, getItemRequest, markItemReturnedRequest, updateItemStatusRequest } from '../api/items';
import Button from '../components/common/Button';
import EmptyState from '../components/common/EmptyState';
import StatusBadge from '../components/items/StatusBadge';
import { useAuth } from '../hooks/useAuth';
import type { Claim } from '../types/claim';
import type { Item } from '../types/item';
import { getErrorMessage } from '../utils/getErrorMessage';
import { canManageItem } from '../utils/itemOwner';

const formatDate = (value: string) => new Intl.DateTimeFormat('en-IN', {
  day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit',
}).format(new Date(value));

const getClaimantEmail = (claim: Claim) =>
  typeof claim.claimant === 'string' ? '' : claim.claimant.email;

const ManageReport = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [item, setItem] = useState<Item | null>(null);
  const [claims, setClaims] = useState<Claim[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionId, setActionId] = useState('');
  const [mutating, setMutating] = useState(false);
  const [returnContact, setReturnContact] = useState({ name: '', phone: '' });

  const load = async () => {
    if (!id) return;
    setError('');
    setLoading(true);
    try {
      const report = await getItemRequest(id);
      if (!canManageItem(report, user)) {
        setError('You do not have permission to manage this report.');
        return;
      }
      setItem(report);
      setClaims(await getClaimsForItemRequest(id));
    } catch (err) {
      setError(getErrorMessage(err, 'Could not load this report and its claims'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, [id, user]);

  const accept = async (claim: Claim) => {
    if (!window.confirm(`Accept ${claim.studentName}'s claim? All other pending claims will be rejected.`)) return;
    setActionId(claim._id);
    try {
      const result = await acceptClaimRequest(claim._id);
      setItem(result.item);
      await load();
    } catch (err) {
      setError(getErrorMessage(err, 'Could not accept claim'));
    } finally { setActionId(''); }
  };

  const reject = async (claim: Claim) => {
    const decisionNote = window.prompt('Optional message for the claimant:', '');
    if (decisionNote === null) return;
    setActionId(claim._id);
    try {
      await rejectClaimRequest(claim._id, decisionNote || undefined);
      await load();
    } catch (err) {
      setError(getErrorMessage(err, 'Could not reject claim'));
    } finally { setActionId(''); }
  };

  const reopen = async () => {
    if (!item) return;
    setMutating(true);
    try { setItem(await updateItemStatusRequest(item._id, 'OPEN')); await load(); }
    catch (err) { setError(getErrorMessage(err, 'Could not reopen report')); }
    finally { setMutating(false); }
  };

  const markReturned = async () => {
    if (!item) return;
    setMutating(true);
    try {
      setItem(await markItemReturnedRequest(item._id, {
        name: returnContact.name || item.claimedBy?.studentName || '',
        phone: returnContact.phone || item.claimedBy?.contactNumber,
      }));
    } catch (err) { setError(getErrorMessage(err, 'Could not mark item returned')); }
    finally { setMutating(false); }
  };

  const remove = async () => {
    if (!item || !window.confirm(`Delete "${item.title}"?`)) return;
    setMutating(true);
    try { await deleteItemRequest(item._id); navigate('/dashboard'); }
    catch (err) { setError(getErrorMessage(err, 'Could not delete report')); }
    finally { setMutating(false); }
  };

  if (loading) return <main className="min-h-[calc(100vh-73px)] bg-slate-50 px-6 py-10"><div className="mx-auto h-96 max-w-5xl animate-pulse rounded-lg bg-white" /></main>;
  if (!item) return <main className="min-h-[calc(100vh-73px)] bg-slate-50 px-6 py-10"><div className="mx-auto max-w-xl rounded-lg bg-white p-8 text-center"><p className="text-sm text-red-600">{error || 'Report not found'}</p><Link className="mt-4 inline-block text-sm font-semibold" to="/dashboard">Back to dashboard</Link></div></main>;

  const pending = claims.filter((claim) => claim.status === 'PENDING');
  const reviewed = claims.filter((claim) => claim.status !== 'PENDING');
  const ClaimCard = ({ claim }: { claim: Claim }) => (
    <article className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2"><StatusBadge status={claim.status === 'ACCEPTED' ? 'CLAIMED' : claim.status === 'PENDING' ? 'OPEN' : 'RETURNED'} /><span className="text-xs font-semibold text-slate-500">{claim.status}</span></div>
          <h2 className="mt-3 font-semibold text-slate-950">{claim.studentName}{claim.rollNumber ? ` (${claim.rollNumber})` : ''}</h2>
          <p className="mt-1 text-sm text-slate-500">Submitted {formatDate(claim.createdAt)}</p>
        </div>
      </div>
      <div className="mt-4 grid gap-3 rounded-lg bg-slate-50 p-3 text-sm sm:grid-cols-2">
        <p><span className="block text-xs font-semibold uppercase tracking-wide text-slate-400">Mobile</span>{claim.contactNumber}</p>
        {getClaimantEmail(claim) && <p><span className="block text-xs font-semibold uppercase tracking-wide text-slate-400">Email</span>{getClaimantEmail(claim)}</p>}
        {claim.studyYear && <p><span className="block text-xs font-semibold uppercase tracking-wide text-slate-400">Study year</span>{claim.studyYear}</p>}
      </div>
      {claim.message && <p className="mt-3 rounded-lg bg-slate-50 p-3 text-sm text-slate-700">{claim.message}</p>}
      {claim.decisionNote && <p className="mt-3 text-sm text-rose-600">Decision note: {claim.decisionNote}</p>}
      {claim.status === 'PENDING' && <div className="mt-4 flex gap-2"><Button loading={actionId === claim._id} onClick={() => void accept(claim)} className="flex-1">Accept</Button><Button variant="secondary" loading={actionId === claim._id} onClick={() => void reject(claim)} className="flex-1">Reject</Button></div>}
    </article>
  );

  return <main className="min-h-[calc(100vh-73px)] bg-slate-50 px-6 py-10"><section className="mx-auto max-w-5xl"><Link to={`/items/${item._id}`} className="text-sm font-medium text-slate-600 hover:text-slate-950">← Back to report</Link><div className="mt-4 flex flex-wrap items-start justify-between gap-4"><div><div className="flex gap-2"><StatusBadge type={item.type} /><StatusBadge status={item.status} /></div><h1 className="mt-3 text-3xl font-semibold text-slate-950">Manage {item.title}</h1><p className="mt-1 text-sm text-slate-600">Review all claims for this {item.type === 'LOST' ? 'lost' : 'found'} item and share contact details securely through the app.</p></div><Link to={`/items/${item._id}/edit`}><Button variant="secondary">Edit report</Button></Link></div>{error && <p className="mt-5 text-sm text-red-600">{error}</p>}<div className="mt-8 grid gap-8 lg:grid-cols-[1fr_280px]"><div><h2 className="text-xl font-semibold text-slate-950">Pending claims ({pending.length})</h2><div className="mt-4 space-y-4">{pending.length ? pending.map((claim) => <ClaimCard key={claim._id} claim={claim} />) : <EmptyState title="No pending claims" message="New claims for this report will appear here." />}</div>{reviewed.length > 0 && <><h2 className="mt-8 text-xl font-semibold text-slate-950">Claim history</h2><div className="mt-4 space-y-4">{reviewed.map((claim) => <ClaimCard key={claim._id} claim={claim} />)}</div></>}</div><aside className="space-y-4"><div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm"><h2 className="font-semibold text-slate-950">Report contact</h2><p className="mt-2 text-sm text-slate-600">Students can see your mobile/contact information and email from the report page to contact you directly.</p><p className="mt-3 rounded-lg bg-slate-50 p-3 text-sm text-slate-700">{item.contactInfo}</p></div><div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm"><h2 className="font-semibold text-slate-950">Manage report</h2>{item.status === 'CLAIMED' && <div className="mt-4 space-y-3"><input value={returnContact.name} onChange={(event) => setReturnContact((current) => ({ ...current, name: event.target.value }))} placeholder={item.claimedBy?.studentName || 'Recipient name'} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" /><input value={returnContact.phone} onChange={(event) => setReturnContact((current) => ({ ...current, phone: event.target.value }))} placeholder={item.claimedBy?.contactNumber || 'Phone number'} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" /><Button loading={mutating} onClick={() => void markReturned()} className="w-full">Mark returned</Button></div>}{item.status !== 'OPEN' && <Button variant="secondary" loading={mutating} onClick={() => void reopen()} className="mt-4 w-full">Reopen report</Button>}<Button variant="secondary" loading={mutating} onClick={() => void remove()} className="mt-4 w-full border-red-200 text-red-700 hover:bg-red-50">Delete report</Button></div></aside></div></section></main>;
};

export default ManageReport;
