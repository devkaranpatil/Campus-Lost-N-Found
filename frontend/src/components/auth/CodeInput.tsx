import FormInput from '../common/FormInput';

/** The code from the email. Phones offer to fill it in, and pasted spaces are dropped. */
const CodeInput = ({ value, onChange }: { value: string; onChange: (code: string) => void }) => (
  <FormInput
    id="email-code"
    label="Code from the email"
    type="text"
    inputMode="numeric"
    autoComplete="one-time-code"
    autoFocus
    required
    pattern="[0-9]{6,10}"
    title="The numbers from the email"
    className="text-center text-xl tracking-[0.3em]"
    value={value}
    onChange={(event) => onChange(event.target.value.replace(/\D/g, '').slice(0, 10))}
  />
);

export default CodeInput;
