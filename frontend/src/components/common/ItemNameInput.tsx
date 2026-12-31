import { useEffect, useRef, useState } from 'react';
import { suggestName } from '../../custody/spelling';
import FormInput from './FormInput';

const LONGEST = 100;

interface ItemNameInputProps { id: string; label: string; placeholder?: string; value: string; onChange: (value: string) => void }

/** The item's name, with an offer to fix a likely misspelling. What was typed stays unless they accept. */
const ItemNameInput = ({ id, value, onChange, ...rest }: ItemNameInputProps) => {
  const box = useRef<HTMLDivElement>(null);
  const [settled, setSettled] = useState(value);
  // Waits until typing pauses, so half a word is not called a mistake.
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), 700);
    return () => window.clearTimeout(timer);
  }, [value]);
  const fixed = settled === value ? suggestName(value) : null;
  const better = fixed && fixed.length <= LONGEST ? fixed : null;

  return (
    <div ref={box}>
      <FormInput id={id} required minLength={3} maxLength={LONGEST} value={value} onChange={(event) => onChange(event.target.value)} {...rest} />
      <p role="status" className="name-hint">
        {better && <>Did you mean <button type="button" onClick={() => { onChange(better); box.current?.querySelector('input')?.focus(); }}>{better}</button>?</>}
      </p>
    </div>
  );
};

export default ItemNameInput;
