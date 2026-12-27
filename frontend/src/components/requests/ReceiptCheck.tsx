import { useState, type FormEvent } from 'react';
import { checkReceipt } from '../../api/requests';
import { formatDateTime } from '../../custody/format';
import type { Receipt } from '../../types/custody';
import { getErrorMessage } from '../../utils/getErrorMessage';
import Button from '../common/Button';
import FormInput from '../common/FormInput';

const MEANING: Record<Receipt['status'], string> = {
  Held: 'The item is held by the college.', Returned: 'The item was handed over to its owner.', Closed: 'Nobody claimed the item in time, so the college donated or disposed of it.',
};

/** Shows a finder that the item they handed in was logged. */
const ReceiptCheck = () => {
  const [code, setCode] = useState('');
  const [result, setResult] = useState<Omit<Receipt, 'code'> | null>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const check = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setResult(undefined);
    try {
      setResult(await checkReceipt(code));
    } catch (err) {
      setError(getErrorMessage(err, 'Could not check that code'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <form onSubmit={(event) => void check(event)} className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1 basis-52">
          <FormInput id="receipt" label="Receipt code" required minLength={8} maxLength={8} autoComplete="off" autoCapitalize="characters" value={code} onChange={(event) => setCode(event.target.value.toUpperCase().trim())} placeholder="8 letters and numbers" className="font-mono tracking-widest" />
        </div>
        <Button type="submit" loading={busy}>Check</Button>
      </form>
      <div role="status" className="mt-4 text-sm">
        {error && <p className="text-red-600">{error}</p>}
        {result === null && <p className="text-red-700">No item has this receipt code. Check it, or ask the guard desk to look it up. If nobody can find it, tell the college.</p>}
        {result && <p className="text-slate-800"><strong>{result.status}.</strong> {MEANING[result.status]} Category: {result.category}. Logged {formatDateTime(result.logged_at)}.</p>}
      </div>
    </>
  );
};

export default ReceiptCheck;
