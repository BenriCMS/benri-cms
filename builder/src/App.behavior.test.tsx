// @vitest-environment happy-dom
import { act, useContext, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from './App';
import { DemoModeContext } from './contexts/DemoModeContext';
const auth = vi.hoisted(() => ({ user: null as null | { role: string }, demo: null as null | object, loading: false, initializationError: null as string | null, retryInitialization: vi.fn() }));
vi.mock('./i18n', () => ({ useI18n: () => ({ text: (s: string) => s }) }));
vi.mock('./contexts/AuthContext', () => ({ useAuth: () => auth, AuthProvider: ({ children }: { children: ReactNode }) => children }));
vi.mock('./contexts/ThemeContext', () => ({ ThemeProvider: ({ children }: { children: ReactNode }) => children }));
vi.mock('./contexts/AdminPreferencesContext', () => ({ AdminPreferencesProvider: ({ children }: { children: ReactNode }) => children }));
vi.mock('./components/layout/AdminSidebar', () => ({ default: ({ mobileOpen, onMobileClose }: any) => <aside data-open={mobileOpen}><button onClick={onMobileClose}>Close navigation</button></aside> }));
vi.mock('./components/layout/DemoNotice', () => ({ default: () => <div>Demo notice</div> }));
vi.mock('./components/screens/AuthScreen', () => ({ default: () => <div>Sign-in form</div> }));
vi.mock('./components/screens/AcceptInvitationScreen', () => ({ default: () => <div>Invitation form</div> }));
vi.mock('./components/screens/PasswordRecoveryScreen', () => ({ default: () => <div>Recovery form</div> }));
vi.mock('./components/screens/Dashboard', () => ({ default: () => <h1>Dashboard screen</h1> }));
vi.mock('./components/screens/PageList', () => ({ default: () => <h1>Page list screen</h1> }));
vi.mock('./components/editor/PageEditor', () => ({ default: () => <h1>Page editor screen</h1> }));
vi.mock('./components/content/CollectionEditor', () => ({ default: () => <h1>Blog screen</h1> }));
vi.mock('./components/screens/MediaLibrary', () => ({ default: () => <h1>Media screen</h1> }));
vi.mock('./components/screens/Plugins', () => ({ default: () => <h1>Plugins screen</h1> }));
vi.mock('./components/screens/CookieConsentSettings', () => ({ default: () => <h1>Cookies screen</h1> }));
vi.mock('./components/screens/SeoSettings', () => ({ default: () => <h1>SEO screen</h1> }));
vi.mock('./components/screens/Settings', () => ({ default: () => <h1 data-demo={String(useContext(DemoModeContext))}>Site settings screen</h1> }));
vi.mock('./components/screens/AdminSettings', () => ({ default: () => <h1>Admin settings screen</h1> }));
vi.mock('./components/screens/Support', () => ({ default: () => <h1>Support screen</h1> }));
let root: Root; let host: HTMLDivElement;
beforeEach(() => {
 vi.clearAllMocks(); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
 auth.demo = null; auth.user = { role: 'admin' }; auth.loading = false; auth.initializationError = null;
 host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });
async function mount(path = '/') { window.history.replaceState({}, '', '/admin' + path); await act(async () => root.render(<App />)); }
it('shows initialization progress and allows retry after connection failure', async () => {
 auth.loading = true; await mount(); expect(host.textContent).toContain('Loading BenriCMS'); expect(host.querySelector('aside')).toBeNull();
 auth.loading = false; auth.initializationError = 'Server unreachable'; await act(async () => root.render(<App />));
 expect(host.textContent).toContain('Server unreachable'); await act(async () => host.querySelector('button')!.click()); expect(auth.retryInitialization).toHaveBeenCalledOnce();
});
for (const [path, screen] of [['/', 'Sign-in form'], ['/accept-invite?token=fixture', 'Invitation form'], ['/forgot-password', 'Recovery form'], ['/reset-password?token=fixture', 'Recovery form']]) {
 it(`keeps guest ${path} outside the authenticated workspace`, async () => { auth.user = null; await mount(path); expect(host.textContent).toBe(screen); expect(host.querySelector('aside')).toBeNull(); });
}
for (const [path, screen] of [['/', 'Dashboard'], ['/pages', 'Page list'], ['/pages/new', 'Page editor'], ['/pages/saved', 'Page editor'], ['/blog', 'Blog'], ['/content', 'Blog'], ['/data', 'Blog'], ['/media', 'Media'], ['/plugins', 'Plugins'], ['/plugins/cookie-consent', 'Cookies'], ['/plugins/seo', 'SEO'], ['/settings', 'Site settings'], ['/settings/site', 'Site settings'], ['/settings/admin', 'Admin settings'], ['/support', 'Support'], ['/missing', 'Dashboard']]) {
 it(`routes an administrator to ${path}`, async () => { await mount(path); expect(host.querySelector('h1')!.textContent).toBe(`${screen} screen`); expect(host.textContent).toContain('Demo notice'); });
}
for (const path of ['/plugins', '/plugins/seo', '/settings/site']) {
 it(`blocks editor access to ${path}`, async () => { auth.user = { role: 'editor' }; await mount(path); expect(host.querySelector('[role=alert]')!.textContent).toContain('Administrator access required'); });
}
it('redirects editors to personal settings and manages mobile navigation state', async () => {
 auth.user = { role: 'editor' }; await mount('/settings'); expect(window.location.pathname).toBe('/admin/settings/admin'); expect(host.textContent).toContain('Admin settings screen');
 const open = host.querySelector<HTMLButtonElement>('[aria-label="Open navigation"]')!;
 expect(open.getAttribute('aria-expanded')).toBe('false'); await act(async () => open.click()); expect(host.querySelector('aside')!.getAttribute('data-open')).toBe('true');
 await act(async () => host.querySelector<HTMLButtonElement>('aside button')!.click()); expect(open.getAttribute('aria-expanded')).toBe('false');
});

it('provides demo mode to appearance controls while retaining the settings routes', async () => {
 auth.demo = {}; await mount('/settings/site');
 expect(host.querySelector('h1')?.dataset.demo).toBe('true');
});
