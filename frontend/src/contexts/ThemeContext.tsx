import { createContext, useContext, useEffect, useRef, useState, ReactNode } from 'react';

export type Theme = 'light' | 'dark' | 'sidebar-dark' | 'sidebar-light';

export const isContentDark = (theme: Theme): boolean => theme === 'dark' || theme === 'sidebar-light';
export const isSidebarDark = (theme: Theme): boolean => theme === 'dark' || theme === 'sidebar-dark';

const VALID_THEMES: Theme[] = ['light', 'dark', 'sidebar-dark', 'sidebar-light'];

interface ThemeContextType {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
  /** true cuando el área de contenido está en modo oscuro */
  isDark: boolean;
  /** true cuando el sidebar está en modo oscuro */
  sidebarDark: boolean;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export const ThemeProvider = ({ children }: { children: ReactNode }) => {
  const [theme, setThemeState] = useState<Theme>(() => {
    // Cargar tema guardado del localStorage
    const savedTheme = localStorage.getItem('theme') as Theme | null;
    return savedTheme && VALID_THEMES.includes(savedTheme) ? savedTheme : 'light';
  });

  const setTheme = (next: Theme) => setThemeState(next);

  const isFirstThemeEffect = useRef(true);
  useEffect(() => {
    // Aplicar tema al cargar y cuando cambie
    localStorage.setItem('theme', theme);
    const root = document.documentElement;
    root.dataset.theme = theme;
    // La clase .dark global solo se usa cuando TODO está oscuro;
    // en los temas mixtos cada scope aplica su propia clase .dark.
    root.classList.toggle('dark', theme === 'dark');

    // Animación suave al cambiar de tema (se omite en la carga inicial)
    if (isFirstThemeEffect.current) {
      isFirstThemeEffect.current = false;
      return;
    }
    root.classList.add('theme-animating');
    const timer = setTimeout(() => root.classList.remove('theme-animating'), 500);
    return () => clearTimeout(timer);
  }, [theme]);

  const toggleTheme = () => {
    setThemeState(prev => prev === 'dark' ? 'light' : 'dark');
  };

  return (
    <ThemeContext.Provider value={{
      theme,
      setTheme,
      toggleTheme,
      isDark: isContentDark(theme),
      sidebarDark: isSidebarDark(theme),
    }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (context === undefined) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
};
