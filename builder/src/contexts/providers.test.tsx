// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AuthProvider, useAuth } from './AuthContext';
import { ThemeProvider, useTheme } from './ThemeContext';
import { AdminPreferencesProvider, useAdminPreferences } from './AdminPreferencesContext';
import { authApi, setUnauthorizedHandler } from '../api/auth';
import { themesApi } from '../api/client';

vi.mock('../api/auth', () => ({ authApi: { status: vi.fn(), me: vi.fn(), login: vi.fn(), setup: vi.fn(), logout: vi.fn(), logoutAllDevices: vi.fn() }, setUnauthorizedHandler: vi.fn() }));
vi.mock('../api/client', () => ({ themesApi: { getActiveCss: vi.fn(), getActiveConfig: vi.fn() } }));
let root: Root;
let host: HTMLDivElement;
let auth: ReturnType<typeof useAuth>;
let theme: ReturnType<typeof useTheme>;
let preferences: ReturnType<typeof useAdminPreferences>;
const user = { id: 'editor', email: 'editor@example.test', role: 'editor' as const };
const session = { user, csrf_token: 'fixture' };
function AuthProbe() { auth = useAuth(); return <span>{auth.loading ? 'loading' : auth.user?.email || 'guest'}</span>; }
function ThemeProbe() { theme = useTheme(); return <span>{theme.themeCss}</span>; }
function PreferencesProbe() { preferences = useAdminPreferences(); return <span>{preferences.resolvedColorMode}</span>; }
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  localStorage.clear();
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  vi.mocked(authApi.status).mockResolvedValue({ setup_required: false, setup_token_required: false, authenticated: false });
  for (const fn of [authApi.me, authApi.login, authApi.setup]) vi.mocked(fn).mockResolvedValue(session);
  vi.mocked(themesApi.getActiveCss).mockResolvedValue('.page { color: red }');
  vi.mocked(themesApi.getActiveConfig).mockResolvedValue({ id: null, name: null, colors: { primary: '#123456' }, fonts: {} });
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it('initializes an authenticated session and demo configuration', async () => {
  vi.mocked(authApi.status).mockResolvedValue({ setup_required: false, setup_token_required: false, authenticated: true, demo: { home_url: 'https://example.test' } });
  await act(async () => root.render(<AuthProvider><AuthProbe /></AuthProvider>));
  expect(host.textContent).toBe(user.email);
  expect(auth.demo).toEqual({ home_url: 'https://example.test' });
  const handler = vi.mocked(setUnauthorizedHandler).mock.calls[0][0];
  act(() => handler?.());
  expect(host.textContent).toBe('guest');
});

it('recovers initialization errors through retry and completes first-admin setup', async () => {
  vi.mocked(authApi.status).mockRejectedValueOnce(new Error('offline'));
  await act(async () => root.render(<AuthProvider><AuthProbe /></AuthProvider>));
  expect(auth.initializationError).toContain('could not be reached');
  vi.mocked(authApi.status).mockResolvedValue({ setup_required: true, setup_token_required: true, authenticated: false });
  await act(async () => auth.retryInitialization());
  expect(auth.initializationError).toBeNull();
  expect(auth.setupTokenRequired).toBe(true);
  await act(async () => auth.setup('admin@example.test', 'password', 'token'));
  expect(authApi.setup).toHaveBeenCalledWith('admin@example.test', 'password', 'token');
  expect(auth.setupRequired).toBe(false);
  expect(auth.setupTokenRequired).toBe(false);
  expect(auth.user).toEqual(user);
});

it('refreshes identity and clears local state even when logout fails', async () => {
  await act(async () => root.render(<AuthProvider><AuthProbe /></AuthProvider>));
  await act(async () => auth.login('editor@example.test', 'password'));
  expect(auth.user).toEqual(user);
  vi.mocked(authApi.me).mockResolvedValue({ ...session, user: { ...user, email: 'changed@example.test' } });
  await act(async () => auth.refreshSession());
  expect(auth.user?.email).toBe('changed@example.test');
  vi.mocked(authApi.logout).mockRejectedValue(new Error('expired'));
  await act(async () => auth.logout());
  expect(auth.user).toBeNull();
  await act(async () => auth.login('editor@example.test', 'password'));
  vi.mocked(authApi.logoutAllDevices).mockRejectedValue(new Error('offline'));
  await act(async () => { await expect(auth.logoutAllDevices()).rejects.toThrow('offline'); });
  expect(auth.user).toBeNull();
});

it('does not fetch session data after an initialization request is abandoned', async () => {
  let resolve!: (value: Awaited<ReturnType<typeof authApi.status>>) => void;
  vi.mocked(authApi.status).mockReturnValue(new Promise(r => { resolve = r; }));
  await act(async () => root.render(<AuthProvider><AuthProbe /></AuthProvider>));
  await act(async () => root.render(<div />));
  await act(async () => resolve({ authenticated: true, setup_required: false, setup_token_required: false }));
  expect(authApi.me).not.toHaveBeenCalled();
  expect(setUnauthorizedHandler).toHaveBeenLastCalledWith(null);
});

it('loads theme CSS and colors, advances revision on refresh, and tolerates missing config', async () => {
  await act(async () => root.render(<ThemeProvider><ThemeProbe /></ThemeProvider>));
  expect(theme.themeColors).toEqual({ primary: '#123456' });
  expect(theme.themeRevision).toBe(1);
  vi.mocked(themesApi.getActiveConfig).mockRejectedValue(new Error('missing config'));
  await act(async () => theme.refreshTheme());
  expect(theme.themeColors).toEqual({});
  expect(theme.themeRevision).toBe(2);
  expect(theme.error).toBeNull();
});

it('shows fallback theme colors on CSS failure and recovers on refresh', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.mocked(themesApi.getActiveCss).mockRejectedValueOnce(new Error('offline'));
  await act(async () => root.render(<ThemeProvider><ThemeProbe /></ThemeProvider>));
  expect(theme.error).toBe('Failed to load theme CSS');
  expect(theme.themeColors.primary).toBe('#0a74da');
  expect(theme.themeCss).toContain('--theme-background: #ffffff');
  expect(theme.isLoading).toBe(false);
  await act(async () => theme.refreshTheme());
  expect(theme.error).toBeNull();
  expect(theme.themeRevision).toBe(1);
});

it('persists partial preferences and applies language and explicit appearance', async () => {
  localStorage.setItem('cms.admin-preferences.v1', JSON.stringify({ language: 'pl', colorMode: 'dark', timezone: 'Europe/Warsaw' }));
  await act(async () => root.render(<AdminPreferencesProvider><PreferencesProbe /></AdminPreferencesProvider>));
  expect(document.documentElement.lang).toBe('pl');
  expect(document.documentElement.dataset.adminTheme).toBe('dark');
  act(() => preferences.updatePreferences({ colorMode: 'light', dateFormat: 'year-month-day' }));
  expect(document.documentElement.style.colorScheme).toBe('light');
  expect(JSON.parse(localStorage.getItem('cms.admin-preferences.v1')!)).toMatchObject({ language: 'pl', timezone: 'Europe/Warsaw', colorMode: 'light', dateFormat: 'year-month-day' });
});

it('falls back from malformed stored preferences and follows system appearance changes', async () => {
  localStorage.setItem('cms.admin-preferences.v1', '{bad');
  const media = new EventTarget();
  vi.spyOn(window, 'matchMedia').mockReturnValue(Object.assign(media, { matches: false }) as MediaQueryList);
  await act(async () => root.render(<AdminPreferencesProvider><PreferencesProbe /></AdminPreferencesProvider>));
  expect(preferences.preferences.language).toBe('en');
  expect(preferences.resolvedColorMode).toBe('light');
  act(() => media.dispatchEvent(Object.assign(new Event('change'), { matches: true })));
  expect(preferences.resolvedColorMode).toBe('dark');
});

it('allows standalone shared controls to request an empty optional theme', async () => {
  function OptionalThemeProbe() { theme = useTheme({ optional: true }); return <span>{Object.keys(theme.themeColors).length}</span>; }
  await act(async () => root.render(<OptionalThemeProbe />));
  expect(host.textContent).toBe('0');
  expect(theme.isLoading).toBe(false);
  expect(themesApi.getActiveConfig).not.toHaveBeenCalled();
});

it('keeps demo appearance across editor remounts, applies colors and fonts, and discards it with the provider', async () => {
  await act(async () => root.render(<ThemeProvider><ThemeProbe /></ThemeProvider>));
  await act(async () => theme.setDemoAppearance({ id: 'dark', name: 'Dark', colors: { primary: '#abcdef' }, fonts: {}, site_font: 'figtree' }, ':root { --theme-background: #111111; }'));
  expect(theme.themeColors.primary).toBe('#abcdef');
  expect(theme.demoAppearanceCss).toContain('--theme-background: #111111');
  expect(theme.demoAppearanceCss).toContain('--theme-primary: #abcdef');
  expect(theme.demoAppearanceCss).toContain("--theme-font-body: 'Figtree'");
  const revision = theme.themeRevision;
  await act(async () => theme.setDemoAppearance({ ...theme.demoAppearance!.config, colors: { primary: '#123abc' } }));
  expect(theme.themeRevision).toBe(revision);
  expect(theme.demoAppearanceCss).toContain('--theme-background: #111111');
  await act(async () => root.render(<ThemeProvider><div /><ThemeProbe /></ThemeProvider>));
  expect(theme.themeColors.primary).toBe('#123abc');
  await act(async () => root.render(<div />));
  await act(async () => root.render(<ThemeProvider><ThemeProbe /></ThemeProvider>));
  expect(theme.demoAppearance).toBeUndefined();
  expect(theme.themeColors.primary).toBe('#123456');
});

it('lets a color-only demo draft follow the initial stylesheet completion', async () => {
  let resolve!: (css: string) => void;
  vi.mocked(themesApi.getActiveCss).mockReturnValue(new Promise(r => { resolve = r; }));
  await act(async () => root.render(<ThemeProvider><ThemeProbe /></ThemeProvider>));
  await act(async () => theme.setDemoAppearance({ id: 'default', name: 'Default', colors: { primary: '#abcdef' }, fonts: {} }, undefined, { primary: '#123456' }));
  await act(async () => resolve('.loaded { display: grid; }'));
  expect(theme.demoAppearanceCss).toContain('.loaded { display: grid; }');
  expect(theme.demoAppearanceCss).toContain('--theme-primary: #abcdef');
  expect(theme.demoAppearance!.baseColors).toEqual({ primary: '#123456' });
});

it('recovers a font-only draft stylesheet without replacing an explicit theme selection', async () => {
  vi.mocked(themesApi.getActiveCss).mockRejectedValueOnce(new Error('offline'));
  vi.spyOn(console, 'error').mockImplementation(() => {});
  await act(async () => root.render(<ThemeProvider><ThemeProbe /></ThemeProvider>));
  const config = { id: 'default', name: 'Default', colors: {}, fonts: {}, site_font: 'figtree' as const };
  await act(async () => theme.setDemoAppearance(config));
  vi.mocked(themesApi.getActiveCss).mockResolvedValue('.recovered { display: flex; }');
  await act(async () => theme.refreshTheme());
  expect(theme.demoAppearanceCss).toContain('.recovered { display: flex; }');
  expect(theme.demoAppearanceCss).toContain("--theme-font-body: 'Figtree'");
  await act(async () => theme.setDemoAppearance(config, '.selected { display: block; }'));
  await act(async () => theme.refreshTheme());
  expect(theme.demoAppearanceCss).toContain('.selected { display: block; }');
  expect(theme.demoAppearanceCss).not.toContain('.recovered');
});

it('keeps palette application enabled when returning to the initial palette, but not for font-only edits', async () => {
  await act(async () => root.render(<ThemeProvider><ThemeProbe /></ThemeProvider>));
  const original = { id: 'default', name: 'Default', colors: { primary: '#123456' }, fonts: {} };
  await act(async () => theme.setDemoAppearance({ ...original, site_font: 'figtree' }));
  expect(theme.demoAppearance!.paletteChanged).toBe(false);
  await act(async () => theme.setDemoAppearance({ ...original, colors: { primary: '#abcdef' } }));
  expect(theme.demoAppearance!.paletteChanged).toBe(true);
  await act(async () => theme.setDemoAppearance(original));
  expect(theme.demoAppearance!.paletteChanged).toBe(true);
});
