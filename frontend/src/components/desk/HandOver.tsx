import { lazy, Suspense, useCallback, useRef, useState, type FormEvent } from 'react';
import { completeRelease, lookupRelease } from '../../api/desk';
import type { ReleaseCheck } from '../../types/custody';
import { getErrorMessage } from '../../utils/getErrorMessage';
import Button from '../common/Button';
import FormInput from '../common/FormInput';
import Panel from '../common/Panel';
import PrivatePhotos from '../common/PrivatePhotos';

// The QR reader is large and only needed when the camera is used.
const QrScanner = lazy(() => import('./QrScanner'));

const STEPS = ['Look up', 'Check the college ID', 'Done'];

type Found = Extract<ReleaseCheck, { ok: true }>;

/** The guard matches tag, code and college ID, then hands the item over. */
const HandOver = () => {
  const [tag, setTag] = useState('');
  const [code, setCode] = useState('');
  const [scanning, setScanning] = useState(false);
  const [found, setFound] = useState<Found | null>(null);
  const [idChecked, setIdChecked] = useState(false);
  const [unlocked, setUnlocked] = useState<boolean | null>(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);

  const reset = () => { setFound(null); setIdChecked(false); setUnlocked(null); setNote(''); };
  const onCode = useCallback((scanned: string) => { setCode(scanned); setScanning(false); }, []);

  const run = async (step: () => Promise<void>, fallback: string) => {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError('');
    try { await step(); } catch (err) { setError(getErrorMessage(err, fallback)); }
    finally { locked.current = false; setBusy(false); }
  };

  const lookUp = (event: FormEvent) => {
    event.preventDefault();
    setDone('');
    void run(async () => {
      reset();
      const result = await lookupRelease(Number(tag), code);
      if (result.ok) setFound(result); else setError(result.message);
    }, 'Could not look that up');
  };

  const handOver = (event: FormEvent) => {
    event.preventDefault();
    if (!found) return;
    void run(async () => {
      const result = await completeRelease({ tag: found.tag, code, idChecked, deviceUnlocked: unlocked, deviceNote: unlocked === false ? note : '' });
      if (!result.ok) { reset(); setError(result.message); return; }
      setDone(`"${result.title}" was handed to ${result.student_name}. The student has been told.`);
      reset();
      setTag('');
      setCode('');
    }, 'The handover was not saved');
  };

  const at = found ? 1 : done ? 2 : 0;
  return (
    <div className="max-w-2xl">
      <ol className="steps">
        {STEPS.map((step, index) => <li key={step} className={index < at ? 'is-done' : ''} aria-current={index === at ? 'step' : undefined}>{step}</li>)}
      </ol>
      {done && <p className="panel mb-5 font-medium text-emerald-700" role="status">{done}</p>}
      {!found && <Panel title={done ? 'Next item' : 'Look up the item'} note="Read the tag on the item. The student shows you the pickup code.">
        <form onSubmit={lookUp} className="space-y-4">
          <FormInput id="release-tag" label="Item tag" inputMode="numeric" pattern="[0-9]+" title="The number on the label" required maxLength={12} autoComplete="off" value={tag} onChange={(event) => { setTag(event.target.value.trim()); reset(); }} />
          <FormInput id="release-code" label="Pickup code" required minLength={6} maxLength={6} autoComplete="off" autoCapitalize="characters" className="code-input" value={code} onChange={(event) => { setCode(event.target.value.toUpperCase().trim()); reset(); }} />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" loading={busy && !found}>Look up</Button>
            {!scanning && <Button type="button" variant="secondary" onClick={() => setScanning(true)}>Scan code</Button>}
          </div>
        </form>
        {scanning && <Suspense fallback={<p className="mt-4 text-sm text-slate-500">Starting the camera…</p>}><QrScanner onCode={onCode} onClose={() => setScanning(false)} /></Suspense>}
        {error && <p className="app-error mt-4" role="alert">{error}</p>}
      </Panel>}

      {found && (
        <Panel title={found.title} note={`Tag ${found.tag} · ${found.category}`}>
          <form onSubmit={handOver} className="space-y-4">
            <PrivatePhotos photos={found.photos} alt={found.title} />
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div><dt className="text-slate-500">Student</dt><dd className="text-base font-semibold text-slate-950">{found.student_name}</dd></div>
              <div><dt className="text-slate-500">Roll number</dt><dd className="text-base font-semibold text-slate-950">{found.roll_number}</dd></div>
            </dl>
            <label className="flex min-h-11 items-center gap-3 text-sm text-slate-900">
              <input type="checkbox" required className="h-5 w-5 shrink-0" checked={idChecked} onChange={(event) => setIdChecked(event.target.checked)} />
              The college ID matches this name, roll number and face
            </label>
            {found.category === 'Electronics' && (
              <fieldset>
                <legend className="text-sm font-semibold text-slate-900">Did the student unlock the device in front of you?</legend>
                <div className="mt-2 flex gap-5 text-sm">
                  <label className="flex min-h-11 items-center gap-2"><input type="radio" name="unlocked" required className="h-5 w-5" checked={unlocked === true} onChange={() => setUnlocked(true)} /> Yes</label>
                  <label className="flex min-h-11 items-center gap-2"><input type="radio" name="unlocked" className="h-5 w-5" checked={unlocked === false} onChange={() => setUnlocked(false)} /> No</label>
                </div>
                {unlocked === false && <FormInput id="device-note" label="Why not?" required minLength={5} maxLength={300} value={note} onChange={(event) => setNote(event.target.value)} placeholder="e.g. The battery is flat" />}
              </fieldset>
            )}
            {error && <p className="app-error" role="alert">{error}</p>}
            <div className="flex flex-wrap gap-2">
              <Button type="submit" loading={busy}>Hand over the item</Button>
              <Button type="button" variant="secondary" disabled={busy} onClick={() => { reset(); setError(''); }}>Back</Button>
            </div>
          </form>
        </Panel>
      )}
    </div>
  );
};

export default HandOver;
