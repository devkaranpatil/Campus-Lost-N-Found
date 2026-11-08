import { useState, type FormEvent } from 'react';
import { completeHandoverRequest } from '../../api/claims';
import { getErrorMessage } from '../../utils/getErrorMessage';
import Button from '../common/Button';

/** Reporter enters the claimant's pickup code to confirm the item changed hands. */
const HandoverForm = ({ claimId, onDone }: { claimId: string; onDone: () => void }) => {
  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      await completeHandoverRequest(claimId, code);
      onDone();
    } catch (err) {
      setError(getErrorMessage(err, 'Could not complete the handover'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3">
      <label htmlFor={`pickup-${claimId}`} className="text-sm font-semibold text-emerald-900">Handing it over? Enter their pickup code</label>
      <div className="mt-2 flex gap-2">
        <input
          id={`pickup-${claimId}`}
          value={code}
          onChange={(event) => setCode(event.target.value.toUpperCase())}
          maxLength={6}
          autoComplete="off"
          placeholder="ABC123"
          className="w-32 rounded-lg border border-emerald-300 bg-white px-3 py-2 font-mono text-sm tracking-widest"
        />
        <Button type="submit" loading={submitting} disabled={code.trim().length !== 6}>Confirm handover</Button>
      </div>
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
    </form>
  );
};

export default HandoverForm;
