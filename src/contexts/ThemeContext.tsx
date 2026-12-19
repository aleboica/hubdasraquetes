import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ThemeContext, type Tema, type ThemeContextValue } from './theme-context';

// Mesma chave já usada pelo site, para não perder a escolha de quem já visitou.
const STORAGE_KEY = 'racketon_theme';

function temaInicial(): Tema {
  if (typeof window === 'undefined') return 'noite';
  try {
    const salvo = window.localStorage.getItem(STORAGE_KEY);
    if (salvo === 'dark') return 'noite';
    if (salvo === 'light') return 'dia';
  } catch {
    // localStorage indisponível: segue a preferência do aparelho
  }
  return window.matchMedia('(prefers-color-scheme: light)').matches ? 'dia' : 'noite';
}

function aplicarTema(tema: Tema) {
  const root = document.documentElement;
  root.dataset.theme = tema;
  root.style.colorScheme = tema === 'noite' ? 'dark' : 'light';
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) meta.content = tema === 'noite' ? '#0A0A0A' : '#F6F7F2';
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [tema, setTemaState] = useState<Tema>(temaInicial);

  useEffect(() => {
    aplicarTema(tema);
  }, [tema]);

  const setTema = useCallback((novo: Tema) => {
    setTemaState(novo);
    try {
      window.localStorage.setItem(STORAGE_KEY, novo === 'noite' ? 'dark' : 'light');
    } catch {
      // ignora: a troca vale para esta visita
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTema(tema === 'noite' ? 'dia' : 'noite');
  }, [tema, setTema]);

  const value = useMemo<ThemeContextValue>(
    () => ({ tema, isDark: tema === 'noite', toggleTheme, setTema }),
    [tema, toggleTheme, setTema]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
