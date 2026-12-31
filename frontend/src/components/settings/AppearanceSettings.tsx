import type { TextSize, ThemeChoice } from '../../context/theme.context';
import { useTheme } from '../../hooks/useTheme';
import { Setting, SwitchRow } from './Setting';

const THEMES: [ThemeChoice, string][] = [['light', 'Light'], ['dark', 'Dark'], ['system', 'Same as device']];
const SIZES: [TextSize, string, string][] = [['normal', 'Normal', '1rem'], ['large', 'Large', '1.2rem'], ['larger', 'Larger', '1.4rem']];

const AppearanceSettings = () => {
  const { choice, setTheme, textSize, setTextSize, lessMotion, setLessMotion } = useTheme();
  return (
    <>
      <Setting title="Theme" note="These settings are kept on this device.">
        <div className="choices" role="radiogroup" aria-label="Theme">
          {THEMES.map(([id, label]) => (
            <button key={id} type="button" role="radio" aria-checked={choice === id} className="choice" onClick={() => setTheme(id)}>
              <span className={`choice-swatch choice-swatch--${id}`} aria-hidden="true" />{label}
            </button>
          ))}
        </div>
      </Setting>
      <Setting title="Text size">
        <div className="choices" role="radiogroup" aria-label="Text size">
          {SIZES.map(([id, label, fontSize]) => (
            <button key={id} type="button" role="radio" aria-checked={textSize === id} className="choice" onClick={() => setTextSize(id)}>
              <span style={{ fontSize }} aria-hidden="true">Aa</span>{label}
            </button>
          ))}
        </div>
      </Setting>
      <Setting title="Motion">
        <SwitchRow label="Less motion" note="Skips the sign-in animation and other movement. Your device's own setting is always respected." checked={lessMotion} onChange={setLessMotion} />
      </Setting>
    </>
  );
};

export default AppearanceSettings;
