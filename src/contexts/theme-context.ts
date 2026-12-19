import { createContext, useContext } from 'react';

export type Tema = 'dia' | 'noite';

export interface ThemeContextValue {
  tema: Tema;
  isDark: boolean;
  toggleTheme: () => void;
  setTema: (tema: Tema) => void;
}

export const ThemeContext = createContext<ThemeContextValue | null>(null);

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme precisa estar dentro de <ThemeProvider>');
  return ctx;
}
