/**
 * Defines React context providers and shared app state logic.
 *
 * File: frontend/src/context/ThemeContext.tsx
 */

import { useEffect, useState, type ReactNode } from 'react';
import { ThemeContext, type Theme } from './theme.context';

const getInitialTheme = (): Theme => {
  const stored = localStorage.getItem('campus-lost-found-theme');
  if (stored === 'light' || stored === 'dark') return stored;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
};

export const ThemeProvider = ({ children }: { children: ReactNode }) => {
  const [theme, setTheme] = useState<Theme>(getInitialTheme);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('campus-lost-found-theme', theme);
  }, [theme]);

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme: () => setTheme((current) => current === 'light' ? 'dark' : 'light') }}>
      {children}
    </ThemeContext.Provider>
  );
};
