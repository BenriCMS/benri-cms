// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import SecuritySettings from './SecuritySettings';
import AuditLogSettings from './AuditLogSettings';
import EmailDeliverySettings from './EmailDeliverySettings';
import AdminSettings from '../screens/AdminSettings';
import { authApi } from '../../api/auth';
const state = vi.hoisted(() => ({ user: { role: 'admin' }, demo: null as null | object, logoutAllDevices: vi.fn(), updatePreferences: vi.fn(), preferences: { language: 'en', colorMode: 'system', dateFormat: 'system', timezone: 'UTC' }, resolvedColorMode: 'dark' }));
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => state }));
vi.mock('../../contexts/AdminPreferencesContext', () => ({ useAdminPreferences: () => state }));
vi.mock('../../i18n', () => ({ useI18n: () => ({ language: 'en', text: (s: string, values?: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, key) => values?.[key] || key) }) }));
vi.mock('./UserManagement', () => ({ default: () => <div>Users panel fixture</div> }));
vi.mock('../../api/auth', () => ({ authApi: { listSessions: vi.fn(), changePassword: vi.fn(), revokeSession: vi.fn(), auditLog: vi.fn(), mailStatus: vi.fn(), sendTestEmail: vi.fn() } }));
let root: Root; let host: HTMLDivElement;
beforeEach(() => {
 vi.resetAllMocks(); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); state.user = { role: 'admin' }; state.demo = null; state.resolvedColorMode = 'dark';
 vi.mocked(authApi.listSessions).mockResolvedValue([]); vi.mocked(authApi.auditLog).mockResolvedValue([]);
 vi.mocked(authApi.mailStatus).mockResolvedValue({ configured: true, transport: 'smtp', automatic_delivery: true, from: 'cms@example.test' } as any);
 vi.mocked(authApi.sendTestEmail).mockResolvedValue({ sent_to: 'admin@example.test' } as any);
 host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
async function mount(Component: typeof SecuritySettings, path = '/') { await act(async () => root.render(<MemoryRouter initialEntries={[path]}><Component /></MemoryRouter>)); }
function button(name: string) { const result = [...host.querySelectorAll('button')].find(e => e.textContent?.trim() === name || e.textContent?.trim().startsWith(name + 'Currently')); expect(result, name).toBeDefined(); return result!; }
async function click(name: string) { await act(async () => button(name).click()); }
async function change(label: string, value: string) {
 const element = [...host.querySelectorAll('label')].find(e => e.textContent?.trim().startsWith(label))?.querySelector('input,select') as HTMLInputElement | HTMLSelectElement;
 expect(element, label).toBeTruthy(); Object.getOwnPropertyDescriptor(element instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype, 'value')!.set!.call(element, value);
 await act(async () => element.dispatchEvent(new Event(element instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true })));
}
async function submit() { await act(async () => host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))); }
const error = (message?: string) => ({ isAxiosError: true, response: { data: { error: message } } });
const session = (id: string, user_agent: string, current = false) => ({ id, user_agent, current, created_at: 1700000000, expires_at: 1800000000 });
it('shows recognizable browsers and platforms and protects the current session from revocation', async () => {
 vi.mocked(authApi.listSessions).mockResolvedValue([
  session('current', 'Edg/120 Windows', true), session('firefox', 'Firefox/123 Linux'), session('chrome', 'Chrome/123 Android'), session('safari', 'Safari/17 Mac OS'), session('ios', 'Safari/17 iPhone'), session('other', 'custom-agent'), session('unknown', 'Unknown device'), session('empty', '')
 ] as any);
 await mount(SecuritySettings); for (const text of ['Microsoft Edge on Windows', 'Firefox on Linux', 'Chrome on Android', 'Safari on macOS', 'Safari on iOS', 'Web browser on Unknown platform', 'Unknown device']) expect(host.textContent).toContain(text);
 expect(button('Current').disabled).toBe(true); await act(async () => [...host.querySelectorAll('button')].find(e => e.textContent === 'Revoke')!.click());
 expect(authApi.revokeSession).toHaveBeenCalledWith('firefox'); expect(authApi.listSessions).toHaveBeenCalledTimes(2);
 await click('Log out all devices'); expect(state.logoutAllDevices).toHaveBeenCalledOnce();
});
it('validates password confirmation and strength before sending a change, then clears secrets', async () => {
 await mount(SecuritySettings); await change('Current password', 'old password'); await change('New password', 'weak'); await submit(); expect(host.textContent).toContain('New passwords do not match');
 await change('Confirm new password', 'weak'); await submit(); expect(host.textContent).toContain('Choose a stronger password'); expect(authApi.changePassword).not.toHaveBeenCalled();
 await change('New password', 'A sufficiently long new password'); await change('Confirm new password', 'A sufficiently long new password'); await submit();
 expect(authApi.changePassword).toHaveBeenCalledWith('old password', 'A sufficiently long new password'); expect(host.textContent).toContain('Password changed. Your other sessions have been signed out.');
 expect([...host.querySelectorAll<HTMLInputElement>('input')].every(e => e.value === '')).toBe(true); expect(authApi.listSessions).toHaveBeenCalledTimes(2);
});
for (const failure of [error('Session unavailable'), error(), new Error('offline')]) {
 it('reports session lookup failures without exposing a stack trace', async () => { vi.mocked(authApi.listSessions).mockRejectedValueOnce(failure); await mount(SecuritySettings); expect(host.querySelector('[role=alert]')).not.toBeNull(); expect(host.textContent).not.toContain('Error:'); });
}
it('keeps password errors retryable and reports failed revocation without removing the session', async () => {
 vi.mocked(authApi.listSessions).mockResolvedValue([session('other', 'Firefox/Linux')] as any); await mount(SecuritySettings);
 vi.mocked(authApi.revokeSession).mockRejectedValueOnce(error('Cannot revoke')); await click('Revoke'); expect(host.textContent).toContain('Cannot revoke'); expect(button('Revoke')).toBeTruthy();
 await change('New password', 'A sufficiently long new password'); await change('Confirm new password', 'A sufficiently long new password'); vi.mocked(authApi.changePassword).mockRejectedValueOnce(error('Current password incorrect')); await submit();
 expect(host.textContent).toContain('Current password incorrect'); expect(button('Change password').disabled).toBe(false); await submit(); expect(host.textContent).toContain('Password changed');
});
it('loads older audit pages with a cursor and applies trimmed filters explicitly', async () => {
 const entries = Array.from({ length: 50 }, (_, index) => ({ id: 100 - index, created_at: 1700000000, action: 'users.password_reset', actor_email: index ? 'admin@example.test' : '', target_type: index ? 'user' : '', target_id: index ? 'user-id' : '', outcome: index ? 'success' : 'failure', ip_address: index ? '192.0.2.1' : '' }));
 vi.mocked(authApi.auditLog).mockResolvedValueOnce(entries as any).mockResolvedValueOnce([{ ...entries[0], id: 50 }] as any);
 await mount(AuditLogSettings); expect(host.querySelectorAll('tbody tr')).toHaveLength(50); expect(host.textContent).toContain('users · password reset'); expect(host.textContent).toContain('System / anonymous');
 await click('Load older events'); expect(authApi.auditLog).toHaveBeenLastCalledWith(expect.objectContaining({ beforeId: 51, limit: 50 })); expect(host.querySelectorAll('tbody tr')).toHaveLength(51);
 await change('Actor email', ' admin@example.test '); await change('Event', ' users.update '); expect(authApi.auditLog).toHaveBeenCalledTimes(2); await submit();
 expect(authApi.auditLog).toHaveBeenLastCalledWith(expect.objectContaining({ actor: 'admin@example.test', action: 'users.update', beforeId: undefined }));
 await change('Outcome', 'failure'); expect(authApi.auditLog).toHaveBeenLastCalledWith(expect.objectContaining({ outcome: 'failure' }));
 await submit(); expect(authApi.auditLog).toHaveBeenCalledTimes(5); expect(host.textContent).toContain('No audit events match');
});
for (const failure of [error('Audit unavailable'), error(), new Error('offline')]) {
 it('supports retrying an audit lookup failure with the same filters', async () => { vi.mocked(authApi.auditLog).mockRejectedValueOnce(failure); await mount(AuditLogSettings); expect(host.querySelector('[role=alert]')).not.toBeNull(); await submit(); expect(host.querySelector('[role=alert]')).toBeNull(); });
}
for (const [transport, automatic_delivery, configured, expected] of [['smtp', true, true, 'Automatic'], ['file', false, true, 'Preview files'], ['disabled', false, false, 'Manual links']] as const) {
 it(`explains ${transport} delivery without exposing credentials`, async () => {
  vi.mocked(authApi.mailStatus).mockResolvedValue({ transport, automatic_delivery, configured, from: 'cms@example.test' } as any); await mount(EmailDeliverySettings);
  expect(host.textContent).toContain(expected); if (configured) { await click('Send test email'); expect(authApi.sendTestEmail).toHaveBeenCalledOnce(); expect(host.textContent).toContain('Test message created for admin@example.test.'); } else { expect(host.querySelector('button')).toBeNull(); expect(host.textContent).toContain('CMS_MAIL_TRANSPORT'); }
 });
}
for (const failure of [error('Delivery refused'), error(), new Error('offline')]) {
 it('retries failed test email delivery', async () => { await mount(EmailDeliverySettings); vi.mocked(authApi.sendTestEmail).mockRejectedValueOnce(failure); await click('Send test email'); expect(host.querySelector('[role=alert]')).not.toBeNull(); await click('Send test email'); expect(host.querySelector('[role=alert]')).toBeNull(); });
}
it('reports mail configuration failure', async () => { vi.mocked(authApi.mailStatus).mockRejectedValueOnce(new Error('offline')); await mount(EmailDeliverySettings); expect(host.textContent).toContain('Email delivery failed.'); expect(host.querySelector('button')).toBeNull(); });
it('updates individual regional and appearance preferences and switches settings sections', async () => {
 vi.spyOn(Intl as any, 'supportedValuesOf').mockReturnValue(['UTC', 'Europe/Warsaw']); await mount(AdminSettings);
 for (const mode of ['Dark', 'Light', 'Use system setting']) await click(mode);
 expect(state.updatePreferences.mock.calls.slice(0, 3)).toEqual([[{ colorMode: 'dark' }], [{ colorMode: 'light' }], [{ colorMode: 'system' }]]);
 await change('Admin language', 'pl'); await change('Date format', 'year-month-day'); await change('Timezone', 'Europe/Warsaw');
 expect(state.updatePreferences).toHaveBeenCalledWith({ language: 'pl' }); expect(state.updatePreferences).toHaveBeenCalledWith({ dateFormat: 'year-month-day' }); expect(state.updatePreferences).toHaveBeenCalledWith({ timezone: 'Europe/Warsaw' });
 const navigation = [...host.querySelectorAll<HTMLButtonElement>('aside button')]; await act(async () => navigation.find(e => e.textContent?.includes('User accounts'))!.click()); expect(host.textContent).toContain('Users panel fixture');
 await act(async () => navigation.find(e => e.textContent?.includes('Security'))!.click()); expect(authApi.listSessions).toHaveBeenCalledOnce();
 await act(async () => navigation.find(e => e.textContent?.includes('Preferences'))!.click()); expect(host.textContent).toContain('Your preferences');
});
it('uses fallback timezones and denies editors the users section', async () => {
 state.user = { role: 'editor' }; state.resolvedColorMode = 'light'; vi.spyOn(Intl as any, 'supportedValuesOf').mockImplementation(() => { throw new Error('unsupported'); });
 await mount(AdminSettings, '/?section=users'); expect(host.textContent).not.toContain('Users panel fixture'); expect(host.textContent).toContain('Your preferences'); expect([...host.querySelectorAll('option')].some(e => e.value === 'Europe/Warsaw')).toBe(true);
});

for (const section of ['users', 'security', 'preferences']) {
 it(`keeps demo ${section} links in browser-local preferences`, async () => {
  state.demo = {}; await mount(AdminSettings, '/?section=' + section);
  expect(host.textContent).toContain('Your preferences');
  expect(host.textContent).not.toContain('Users panel fixture');
  expect(host.querySelector('aside')!.textContent).not.toContain('Security');
  expect(host.querySelector('aside')!.textContent).not.toContain('User accounts');
  expect(authApi.listSessions).not.toHaveBeenCalled();
  await click('Dark'); expect(state.updatePreferences).toHaveBeenCalledWith({ colorMode: 'dark' });
 });
}
