import { createContext, useContext, useLayoutEffect, useState, useSyncExternalStore, ReactNode } from 'react';

export type Theme = 'light' | 'dark';
export type ThemePreference = Theme | 'system';

const ThemeContext = createContext<{
  theme: Theme;
  preference: ThemePreference;
  setPreference: (preference: ThemePreference) => void;
} | null>(null);

const systemColorScheme = window.matchMedia('(prefers-color-scheme: dark)');
const getSystemTheme = (): Theme => systemColorScheme.matches ? 'dark' : 'light';

function subscribeToSystemTheme(onChange: () => void) {
  systemColorScheme.addEventListener('change', onChange);
  return () => systemColorScheme.removeEventListener('change', onChange);
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreference] = useState<ThemePreference>(() => {
    const saved = document.documentElement.dataset.themePreference;
    return saved === 'dark' || saved === 'system' ? saved : 'light';
  });
  const systemTheme = useSyncExternalStore(subscribeToSystemTheme, getSystemTheme);
  const theme = preference === 'system' ? systemTheme : preference;

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  useLayoutEffect(() => {
    document.documentElement.dataset.themePreference = preference;
    try { localStorage.setItem('deployer-theme', preference); } catch { /* Storage may be disabled. */ }
  }, [preference]);

  return (
    <ThemeContext.Provider value={{ theme, preference, setPreference }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useTheme requires ThemeProvider');
  return context;
}
