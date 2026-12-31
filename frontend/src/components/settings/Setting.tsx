import type { ReactNode } from 'react';

/** One block on a settings page. */
export const Setting = ({ title, note, children }: { title: string; note?: ReactNode; children?: ReactNode }) => (
  <section className="setting">
    <h2>{title}</h2>
    {note && <p>{note}</p>}
    {children && <div className="mt-4">{children}</div>}
  </section>
);

export type SaveState = { text: string; error: boolean };
export const IDLE: SaveState = { text: '', error: false };
export const Status = ({ text, error }: SaveState) =>
  text ? <p role={error ? 'alert' : 'status'} className={`mt-3 text-sm ${error ? 'text-red-600' : 'text-emerald-700'}`}>{text}</p> : null;

interface SwitchRowProps { label: string; note?: string; checked: boolean; disabled?: boolean; onChange: (on: boolean) => void; /** When the label alone is not clear to a screen reader. */ name?: string }
export const SwitchRow = ({ label, note, checked, disabled, onChange, name }: SwitchRowProps) => (
  <label className="setting-row">
    <span>{label}{note && <small>{note}</small>}</span>
    <input type="checkbox" className="switch" aria-label={name} checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
  </label>
);
