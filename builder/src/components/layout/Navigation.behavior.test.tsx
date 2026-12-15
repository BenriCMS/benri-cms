// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import AdminSidebar from './AdminSidebar';
import DemoNotice from './DemoNotice';
import DemoLaunchSignup from './DemoLaunchSignup';
import Dashboard from '../screens/Dashboard';
import PreviewPane from '../screens/PreviewPane';
import { pagesApi } from '../../api/client';
const state = vi.hoisted(() => ({ user: { email: 'admin@example.test', role: 'admin' }, logout: vi.fn(), demo: null as null | { home_url: string; cloud_name?: string; signup_url?: string }, language: 'en', text: (s: string) => s }));
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => state }));
vi.mock('../../i18n', () => ({ useI18n: () => ({ language: state.language, text: state.text, t: (_key: string, fallback: string) => fallback }) }));
vi.mock('../../api/client', () => ({ pagesApi: { preview: vi.fn() } }));
let root: Root; let host: HTMLDivElement;
beforeEach(() => {
 vi.resetAllMocks(); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); localStorage.clear(); state.user = { email: 'admin@example.test', role: 'admin' }; state.demo = null; state.language = 'en';
 host = document.createElement('div'); document.body.append(host); root = createRoot(host); vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
async function mount(element: React.ReactNode, path = '/') { await act(async () => root.render(<MemoryRouter initialEntries={[path]}>{element}</MemoryRouter>)); }
async function click(selector: string) { const element = document.querySelector<HTMLButtonElement>(selector)!; expect(element, selector).toBeTruthy(); await act(async () => element.click()); }
it('persists sidebar collapse and hides administrator-only navigation for editors', async () => {
 localStorage.setItem('cms-sidebar-collapsed', 'true'); state.user.role = 'editor'; const close = vi.fn(); await mount(<AdminSidebar mobileOpen onMobileClose={close} />, '/pages');
 expect(host.querySelector('aside.admin-sidebar')!.classList.contains('is-collapsed')).toBe(true); expect(host.querySelector('a[href="/plugins"]')).toBeNull(); expect(host.querySelector('a[href="/pages"]')!.getAttribute('aria-current')).toBe('page');
 expect(host.querySelector('a[href="/pages"]')!.getAttribute('title')).toBe('Pages'); expect(close).toHaveBeenCalledOnce();
 await click('[aria-label="Expand navigation"]'); expect(localStorage.getItem('cms-sidebar-collapsed')).toBe('false');
 await click('[aria-label="Collapse navigation"]'); expect(localStorage.getItem('cms-sidebar-collapsed')).toBe('true');
 await click('[aria-label="Close navigation"]'); expect(close).toHaveBeenCalledTimes(2);
});
it('closes the account drawer on escape, backdrop, explicit close and route changes', async () => {
 const close = vi.fn(); await mount(<AdminSidebar mobileOpen={false} onMobileClose={close} />);
 for (const selector of ['.admin-account-drawer-close', '.admin-account-drawer-backdrop']) {
  await click('[aria-label="Account options"]'); expect(host.querySelector('.admin-account-menu')!.getAttribute('aria-expanded')).toBe('true'); await click(selector); expect(host.querySelector('.admin-account-menu')!.getAttribute('aria-expanded')).toBe('false');
 }
 await click('[aria-label="Account options"]'); await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))); expect(host.querySelector('.admin-account-menu')!.getAttribute('aria-expanded')).toBe('true');
 await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))); expect(host.querySelector('.admin-account-menu')!.getAttribute('aria-expanded')).toBe('false');
 await click('[aria-label="Account options"]'); await click('.admin-account-drawer-link--logout'); expect(state.logout).toHaveBeenCalledOnce();
 await click('a[href="/support"]'); expect(host.querySelector('.admin-account-menu')!.getAttribute('aria-expanded')).toBe('false'); expect(close).toHaveBeenCalledTimes(2);
});
it('offers dashboard shortcuts to the actual content routes', async () => {
 await mount(<Dashboard />); expect([...host.querySelectorAll('a')].map(e => e.getAttribute('href'))).toEqual(['/pages', '/blog', '/settings']);
});
it('only displays the demo notice in a demo and opens the launch-list dialog', async () => {
 await mount(<DemoNotice />); expect(host.childElementCount).toBe(0);
 state.demo = { home_url: 'https://example.test', cloud_name: 'Sample Cloud' }; await mount(<DemoNotice />);
 expect(host.textContent).toContain('Sample Cloud'); expect(host.querySelector('a')!.getAttribute('href')).toBe('https://example.test');
 await click('.demo-notice-actions button'); expect(document.querySelector('[role=dialog]')!.textContent).toContain('Sample Cloud is coming soon'); expect(document.body.textContent).toContain('launch list is not available');
});
async function signup() {
 const email = document.querySelector<HTMLInputElement>('#demo-launch-email')!;
 Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(email, '  reader@example.test  ');
 await act(async () => email.dispatchEvent(new Event('input', { bubbles: true })));
 await click('input[name=consent]');
 await act(async () => document.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
}
it('sends an explicit public signup without CMS credentials and closes after success', async () => {
 const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) }); vi.stubGlobal('fetch', fetch); state.language = 'pl'; const close = vi.fn();
 await mount(<DemoLaunchSignup isOpen onOpenChange={close} cloudName="Sample Cloud" signupUrl="https://signup.example.test" />); await signup();
 expect(fetch).toHaveBeenCalledWith('https://signup.example.test', { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'reader@example.test', language: 'pl', consent: true }) });
 expect(document.querySelector('[role=status]')!.textContent).toContain("You're on the list"); await click('.demo-launch-success button'); expect(close).toHaveBeenCalledWith(false);
});
for (const response of [{ ok: false, status: 429 }, { ok: false, status: 500 }, { ok: true, json: async () => ({ ok: false }) }]) {
 it('keeps failed launch subscriptions retryable', async () => {
  const fetch = vi.fn().mockResolvedValue(response); vi.stubGlobal('fetch', fetch); await mount(<DemoLaunchSignup isOpen onOpenChange={vi.fn()} cloudName="Sample" signupUrl="https://signup.example.test" />); await signup();
  expect(document.querySelector('[role=alert]')).not.toBeNull(); expect(document.querySelector<HTMLButtonElement>('button[type=submit]')!.disabled).toBe(false);
 });
}
it('does not send a launch signup without consent', async () => {
 const fetch = vi.fn(); vi.stubGlobal('fetch', fetch); await mount(<DemoLaunchSignup isOpen onOpenChange={vi.fn()} cloudName="Sample" signupUrl="https://signup.example.test" />);
 await act(async () => document.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))); expect(fetch).not.toHaveBeenCalled();
});
it('shows a save hint for a new page and refreshes saved previews with a script-restricting sandbox', async () => {
 await mount(<PreviewPane pageId="new" />); expect(pagesApi.preview).not.toHaveBeenCalled(); expect(host.querySelector('iframe')!.srcdoc).toContain('Save page to see preview');
 vi.mocked(pagesApi.preview).mockResolvedValue('<h1>Saved page</h1>'); await mount(<PreviewPane pageId="saved" />);
 expect(pagesApi.preview).toHaveBeenCalledWith('saved'); expect(host.querySelector('iframe')!.getAttribute('sandbox')).toBe('allow-same-origin'); expect(host.querySelector('iframe')!.srcdoc).toBe('<h1>Saved page</h1>');
 vi.mocked(pagesApi.preview).mockRejectedValueOnce(new Error('offline')); await click('.preview-pane-header button'); expect(host.querySelector('iframe')!.srcdoc).toContain('Could not load preview');
});
it('blocks duplicate launch-list requests while the first submission is pending', async () => {
 let finish!: (value: any) => void; const fetch = vi.fn().mockReturnValue(new Promise(resolve => { finish = resolve; })); vi.stubGlobal('fetch', fetch);
 await mount(<DemoLaunchSignup isOpen onOpenChange={vi.fn()} cloudName="Sample" signupUrl="https://signup.example.test" />); await signup();
 expect(document.querySelector<HTMLButtonElement>('button[type=submit]')!.disabled).toBe(true);
 await act(async () => document.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))); expect(fetch).toHaveBeenCalledOnce();
 await act(async () => finish({ ok: true, json: async () => ({ ok: true }) })); expect(document.querySelector('[role=status]')!.textContent).toContain("You're on the list");
});
