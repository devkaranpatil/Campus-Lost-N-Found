import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import Button from './Button';
import { getErrorMessage } from '../../utils/getErrorMessage';

interface ReasonDialogProps {
  title: string;
  /** What will happen, and who will see the reason. */
  note: string;
  confirmLabel: string;
  /** Leave out the reason box for steps that don't record one. */
  withoutReason?: boolean;
  /** Extra fields above the reason. */
  children?: ReactNode;
  onConfirm: (reason: string) => Promise<void>;
  onClose: () => void;
}

/** Asks for the written reason every staff decision needs. Stays open if the step fails. */
const ReasonDialog = ({ title, note, confirmLabel, withoutReason = false, children, onConfirm, onClose }: ReasonDialogProps) => {
  const ref = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  const confirm = async (event: FormEvent) => {
    event.preventDefault();
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    try {
      await onConfirm(reason.trim());
      onClose();
    } catch (err) {
      setError(getErrorMessage(err, 'That did not work. Please try again.'));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <dialog
      ref={ref}
      aria-label={title}
      className="m-auto w-[min(92vw,480px)] rounded-xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl backdrop:bg-black/50"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <form onSubmit={(event) => void confirm(event)}>
        <h2 className="text-lg font-semibold text-slate-950">{title}</h2>
        <p className="mt-2 text-sm text-slate-600">{note}</p>
        <div className="mt-4 space-y-4">
          {children}
          {!withoutReason && (
            <div>
              <label htmlFor="decision-reason" className="form-label">Reason</label>
              <textarea id="decision-reason" className="form-control mt-1.5 w-full" required minLength={5} maxLength={300} rows={3} value={reason} onChange={(event) => setReason(event.target.value)} />
            </div>
          )}
        </div>
        {error && <p className="app-error mt-4" role="alert">{error}</p>}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button type="button" variant="secondary" disabled={busy} onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy}>{confirmLabel}</Button>
        </div>
      </form>
    </dialog>
  );
};

export default ReasonDialog;
