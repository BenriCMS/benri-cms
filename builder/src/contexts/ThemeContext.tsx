import {
  createContext,
  useContext,
  useState,
  useEffect,
  ReactNode,
  useCallback,
} from 'react';
import { themesApi, ThemeColors, ThemeConfig } from '../api/client';
import { SITE_FONT_CHOICES } from '../utils/fontCatalog';

interface ThemeContextType {
  themeCss: string;
  themeColors: Partial<ThemeColors>;
  themeRevision: number;
  isLoading: boolean;
  error: string | null;
  refreshTheme: () => Promise<void>;
  demoAppearance?: { config: ThemeConfig; css: string; paletteChanged: boolean; baseColors: Partial<ThemeColors> };
  demoAppearanceCss?: string;
  setDemoAppearance: (config: ThemeConfig, css?: string, baseColors?: Partial<ThemeColors>) => void;
}

const ThemeContext = createContext<ThemeContextType | null>(null);

interface ThemeProviderProps {
  children: ReactNode;
}

export function ThemeProvider({ children }: ThemeProviderProps) {
  const [demoDraft, setDemoDraft] = useState<{ config: ThemeConfig; css?: string; paletteChanged: boolean; baseColors: Partial<ThemeColors> }>();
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

  const setDemoAppearance = useCallback((config: ThemeConfig, css?: string, baseColors?: Partial<ThemeColors>) => {
    setDemoDraft(current => {
      const originalColors = current?.baseColors ?? baseColors ?? themeColors;
      const paletteChanged = current?.paletteChanged || css !== undefined ||
        Object.keys({ ...originalColors, ...config.colors }).some(key =>
          originalColors[key as keyof ThemeColors] !== config.colors[key as keyof ThemeColors]);
      return { config, css: css ?? current?.css, baseColors: originalColors, paletteChanged };
    });
  }, [themeColors]);
  // Color/font-only drafts follow stylesheet loading and recovery. Only an
  // explicit theme selection owns a separate stylesheet.
  const demoAppearance = demoDraft && { ...demoDraft, css: demoDraft.css ?? themeCss };
  // Only accept palette values here; never turn arbitrary user input into CSS.
  const declarations = Object.entries(demoAppearance?.config.colors ?? {})
    .filter(([key, value]) => /^[a-z_]+$/.test(key) && /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value ?? ''))
    .map(([key, value]) => `--theme-${key.replace(/_/g, '-')}: ${value};`);
  const font = SITE_FONT_CHOICES.find(choice => choice.id === demoAppearance?.config.site_font);
  if (font) declarations.push(`--theme-font-heading: ${font.stack}; --theme-font-body: ${font.stack};`);
  const demoAppearanceCss = demoAppearance
    ? `${demoAppearance.css}\n:root { ${declarations.join(' ')} }`
    : '';

  const value: ThemeContextType = {
    themeCss: demoAppearance ? demoAppearanceCss : themeCss,
    themeColors: demoAppearance?.config.colors ?? themeColors,
    demoAppearance, demoAppearanceCss, setDemoAppearance,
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
  isLoading: false, error: null, refreshTheme: async () => {}, setDemoAppearance: () => {},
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
