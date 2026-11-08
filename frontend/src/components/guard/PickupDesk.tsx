import { useCallback, useState, type FormEvent } from 'react';
import QrScanner from './QrScanner';
import { completePickupRequest, lookupPickupRequest } from '../../api/admin';
import type { PickupLookup } from '../../types/admin';
import { getErrorMessage } from '../../utils/getErrorMessage';
import Button from '../common/Button';

/** Guard looks up a student's pickup code, checks their ID, and hands the item over. */
const PickupDesk = ({ onChanged }: { onChanged: () => void }) => {
  const [code, setCode] = useState('');
  const [claim, setClaim] = useState<PickupLookup | null>(null);
  const [looking, setLooking] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [scanning, setScanning] = useState(false);

  const runLookup = useCallback(async (value: string) => {
    setLooking(true);
    setError('');
    setDone('');
    setClaim(null);
    try {
      setClaim(await lookupPickupRequest(value));
    } catch (err) {
      setError(getErrorMessage(err, 'Could not look up that code'));
    } finally {
      setLooking(false);
    }
  }, []);

  const lookup = (event: FormEvent) => {
    event.preventDefault();
    void runLookup(code);
  };

  const handleScan = useCallback((scanned: string) => {
    setScanning(false);
    setCode(scanned);
    void runLookup(scanned);
  }, [runLookup]);

  const complete = async () => {
    if (!claim) return;
    setCompleting(true);
    setError('');
    try {
      const item = await completePickupRequest(code);
      setDone(`"${item.title}" handed to ${claim.studentName} and marked returned.`);
      setClaim(null);
      setCode('');
      onChanged();
    } catch (err) {
      setError(getErrorMessage(err, 'Could not complete the handover'));
    } finally {
      setCompleting(false);
    }
  };

  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-[360px_1fr]">
      <form onSubmit={lookup} className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-base font-semibold text-slate-950">Pickup desk</h2>
        <p className="mt-1 text-sm text-slate-500">Type the 6-character code from the student's My Claims page, or scan their QR code.</p>
        <label htmlFor="pickup-code" className="mt-4 block text-xs font-semibold uppercase tracking-wide text-slate-500">Pickup code</label>
        <div className="mt-1 flex gap-2">
          <input
            id="pickup-code"
            value={code}
            onChange={(event) => setCode(event.target.value.toUpperCase())}
            maxLength={6}
            autoComplete="off"
            placeholder="ABC123"
            className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 font-mono text-lg tracking-widest"
          />
          <Button type="submit" loading={looking} disabled={code.trim().length !== 6} className="shrink-0 whitespace-nowrap">Look up</Button>
        </div>
        {scanning ? (
          <QrScanner onCode={handleScan} onClose={() => setScanning(false)} />
        ) : (
          <Button type="button" variant="secondary" className="mt-3" onClick={() => setScanning(true)}>Scan QR code with camera</Button>
        )}
        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
        {done && <p className="mt-3 text-sm font-medium text-emerald-700">{done}</p>}
      </form>

      {claim && (
        <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Claim found</p>
          <h3 className="mt-1 text-xl font-semibold text-slate-950">{claim.item?.title || 'Report no longer available'}</h3>
          <p className="mt-1 text-sm text-slate-500">
            {claim.item ? `${claim.item.category} · ${claim.item.location} · ${claim.item.custody === 'AT_DESK' ? 'held at the desk' : 'still with the finder'}` : ''}
          </p>
          <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
            <div><dt className="text-slate-500">Student</dt><dd className="font-medium text-slate-900">{claim.studentName}</dd></div>
            <div><dt className="text-slate-500">Roll number</dt><dd className="font-medium text-slate-900">{claim.rollNumber || 'Not given'}</dd></div>
            <div><dt className="text-slate-500">Account email</dt><dd className="font-medium text-slate-900">{claim.claimant?.email || 'Unknown'}</dd></div>
            <div><dt className="text-slate-500">Contact</dt><dd className="font-medium text-slate-900">{claim.contactNumber}</dd></div>
          </dl>
          {claim.item?.verificationQuestion && (
            <div className="mt-4 rounded-lg bg-slate-50 p-3 text-sm">
              <p className="text-slate-500">Ownership question: {claim.item.verificationQuestion}</p>
              <p className="mt-1"><span className="text-slate-500">Expected:</span> <strong>{claim.item.verificationSecret}</strong> · <span className="text-slate-500">They said:</span> <strong>{claim.verificationAnswer || '—'}</strong></p>
            </div>
          )}
          <p className="mt-4 text-sm text-slate-600">Check their college ID matches before handing the item over.</p>
          <Button type="button" className="mt-3" loading={completing} onClick={() => void complete()}>Hand over and mark returned</Button>
        </div>
      )}
    </div>
  );
};

export default PickupDesk;
