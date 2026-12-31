import { useEffect, useState, type ReactNode } from 'react';
import { MotionConfig } from 'motion/react';
import { ThemeContext, type TextSize, type ThemeChoice } from './theme.context';

const KEYS = { theme: 'campus-lost-found-theme', text: 'refound-text-size', motion: 'refound-less-motion' };

const pick = <T extends string>(key: string, allowed: readonly T[], fallback: T): T => {
  const stored = localStorage.getItem(key) as T | null;
  return stored && allowed.includes(stored) ? stored : fallback;
};
const darkDevice = () => window.matchMedia('(prefers-color-scheme: dark)');

/** Appearance settings. They belong to this device, so they stay in the browser. */
export const ThemeProvider = ({ children }: { children: ReactNode }) => {
  const [choice, setTheme] = useState<ThemeChoice>(() => pick(KEYS.theme, ['light', 'dark', 'system'], 'system'));
  const [textSize, setTextSize] = useState<TextSize>(() => pick(KEYS.text, ['normal', 'large', 'larger'], 'normal'));
  const [lessMotion, setLessMotion] = useState(() => localStorage.getItem(KEYS.motion) === 'yes');
  const [deviceDark, setDeviceDark] = useState(() => darkDevice().matches);
  const theme = choice === 'system' ? (deviceDark ? 'dark' : 'light') : choice;

  useEffect(() => {
    const query = darkDevice();
    const follow = () => setDeviceDark(query.matches);
    query.addEventListener('change', follow);
    return () => query.removeEventListener('change', follow);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem(KEYS.theme, choice);
  }, [theme, choice]);

  useEffect(() => {
    document.documentElement.dataset.text = textSize;
    localStorage.setItem(KEYS.text, textSize);
  }, [textSize]);

  useEffect(() => {
    document.documentElement.dataset.motion = lessMotion ? 'less' : 'normal';
    localStorage.setItem(KEYS.motion, lessMotion ? 'yes' : 'no');
  }, [lessMotion]);

  return (
    <ThemeContext.Provider value={{ theme, choice, setTheme, textSize, setTextSize, lessMotion, setLessMotion }}>
      <MotionConfig reducedMotion={lessMotion ? 'always' : 'user'}>{children}</MotionConfig>
    </ThemeContext.Provider>
  );
};
