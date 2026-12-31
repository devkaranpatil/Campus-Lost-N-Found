import { createContext } from 'react';

export type Theme = 'light' | 'dark';
export type ThemeChoice = Theme | 'system';
export type TextSize = 'normal' | 'large' | 'larger';

export interface ThemeContextValue {
  /** What is on screen now. */
  theme: Theme;
  /** What the person picked; "system" follows the device. */
  choice: ThemeChoice;
  setTheme: (choice: ThemeChoice) => void;
  textSize: TextSize;
  setTextSize: (size: TextSize) => void;
  /** Picked in settings; the device's own setting also counts, see useLessMotion. */
  lessMotion: boolean;
  setLessMotion: (less: boolean) => void;
}

export const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);
