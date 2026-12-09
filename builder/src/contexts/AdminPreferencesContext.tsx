import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

export type AdminColorMode = 'system' | 'light' | 'dark';
export type AdminLanguage = 'en' | 'pl' | 'de' | 'fr' | 'es';
export type AdminDateFormat =
  | 'system'
  | 'day-month-year'
  | 'month-day-year'
  | 'year-month-day';

export interface AdminPreferences {
  colorMode: AdminColorMode;
  language: AdminLanguage;
  dateFormat: AdminDateFormat;
  timezone: string;
}

interface AdminPreferencesContextValue {
  preferences: AdminPreferences;
  resolvedColorMode: 'light' | 'dark';
  updatePreferences: (next: Partial<AdminPreferences>) => void;
}

const STORAGE_KEY = 'cms.admin-preferences.v1';

const defaultPreferences: AdminPreferences = {
  colorMode: 'system',
  language: 'en',
  dateFormat: 'system',
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
};

const AdminPreferencesContext =
  createContext<AdminPreferencesContextValue | null>(null);

function loadPreferences(): AdminPreferences {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return stored
      ? { ...defaultPreferences, ...JSON.parse(stored) }
      : defaultPreferences;
  } catch {
    return defaultPreferences;
  }
}

export function AdminPreferencesProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [preferences, setPreferences] =
    useState<AdminPreferences>(loadPreferences);
  const [systemMode, setSystemMode] = useState<'light' | 'dark'>(() =>
    window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  );

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = (event: MediaQueryListEvent) =>
      setSystemMode(event.matches ? 'dark' : 'light');
    media.addEventListener('change', handleChange);
    return () => media.removeEventListener('change', handleChange);
  }, []);

  const resolvedColorMode =
    preferences.colorMode === 'system' ? systemMode : preferences.colorMode;

  useEffect(() => {
    document.documentElement.dataset.adminTheme = resolvedColorMode;
    document.documentElement.style.colorScheme = resolvedColorMode;
  }, [resolvedColorMode]);

  useEffect(() => {
    document.documentElement.lang = preferences.language;
  }, [preferences.language]);

  const updatePreferences = useCallback((next: Partial<AdminPreferences>) => {
    setPreferences((current) => {
      const updated = { ...current, ...next };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      return updated;
    });
  }, []);

  const value = useMemo(
    () => ({
      preferences,
      resolvedColorMode,
      updatePreferences,
    }),
    [preferences, resolvedColorMode, updatePreferences]
  );

  return (
    <AdminPreferencesContext.Provider value={value}>
      {children}
    </AdminPreferencesContext.Provider>
  );
}

export function useAdminPreferences() {
  const context = useContext(AdminPreferencesContext);
  if (!context) {
    throw new Error(
      'useAdminPreferences must be used within AdminPreferencesProvider'
    );
  }
  return context;
}
