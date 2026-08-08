/**
 * Defines React context providers and shared app state logic.
 *
 * File: frontend/src/context/theme.context.ts
 */

import { createContext } from 'react';

export type Theme = 'light' | 'dark';

export interface ThemeContextValue {
  theme: Theme;
  toggleTheme: () => void;
}

export const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);
