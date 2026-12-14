import {
  createContext,
  useContext,
  useState,
  useEffect,
  ReactNode,
  useCallback,
} from 'react';
import { themesApi, ThemeColors } from '../api/client';

interface ThemeContextType {
  themeCss: string;
  themeColors: Partial<ThemeColors>;
  themeRevision: number;
  isLoading: boolean;
  error: string | null;
  refreshTheme: () => Promise<void>;
}

const ThemeContext = createContext<ThemeContextType | null>(null);

interface ThemeProviderProps {
  children: ReactNode;
}

export function ThemeProvider({ children }: ThemeProviderProps) {
  const [themeCss, setThemeCss] = useState<string>('');
  const [themeColors, setThemeColors] = useState<Partial<ThemeColors>>({});
  const [themeRevision, setThemeRevision] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadThemeCss = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      const [css, config] = await Promise.all([
        themesApi.getActiveCss(),
        themesApi.getActiveConfig().catch(() => ({ colors: {} })),
      ]);
      setThemeCss(css);
      setThemeColors(config.colors || {});
      setThemeRevision((revision) => revision + 1);
    } catch (err) {
      console.error('Failed to load theme CSS:', err);
      setError('Failed to load theme CSS');
      // Provide minimal fallback CSS and colors
      setThemeCss(`
        :root {
          --theme-primary: #0a74da;
          --theme-secondary: #ff5722;
          --theme-text: #1e293b;
          --theme-background: #ffffff;
        }
      `);
      setThemeColors({
        primary: '#0a74da',
        secondary: '#ff5722',
        text: '#1e293b',
        background: '#ffffff',
      });
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadThemeCss();
  }, [loadThemeCss]);

  const value: ThemeContextType = {
    themeCss,
    themeColors,
    themeRevision,
    isLoading,
    error,
    refreshTheme: loadThemeCss,
  };

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

const EMPTY_THEME: ThemeContextType = {
  themeCss: '', themeColors: {}, themeRevision: 0,
  isLoading: false, error: null, refreshTheme: async () => {},
};

export function useTheme(options?: { optional: boolean }): ThemeContextType {
  const context = useContext(ThemeContext);
  if (!context && options?.optional) return EMPTY_THEME;
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
}

export default ThemeContext;
