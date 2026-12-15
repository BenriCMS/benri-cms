// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import UserManagement from './UserManagement';
import { authApi, type ManagedUser } from '../../api/auth';
vi.mock('../../i18n', () => ({ useI18n: () => ({ text: (s: string, values?: Record<string, unknown>) => s.replace(/\{(\w+)\}/g, (_, key) => String(values?.[key])) }) }));
vi.mock('../../api/auth', () => ({ authApi: { listUsers: vi.fn(), createUser: vi.fn(), resendInvitation: vi.fn(), updateUserAccess: vi.fn(), resetUserPassword: vi.fn(), deleteUser: vi.fn() } }));
const state = vi.hoisted(() => ({ demo: null as null | { home_url: string }, logout: vi.fn() }));
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'self' }, demo: state.demo, logout: state.logout }) }));
let root: Root; let host: HTMLDivElement;
const member: ManagedUser = { id: 'member', email: 'member@example.test', role: 'editor', disabled: false, invited: false, created_at: 1 };
const invitation = { ...member, invitation_url: 'https://example.test/invite/fixture', invitation_token: 'fixture', invitation_expires_at: 1, delivery: 'manual' as const };
beforeEach(() => {
 vi.resetAllMocks(); state.demo = null; vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
 host = document.createElement('div'); document.body.append(host); root = createRoot(host);
 vi.mocked(authApi.listUsers).mockResolvedValue([{ ...member }, { ...member, id: 'self', email: 'admin@example.test', role: 'admin' }]);
 vi.mocked(authApi.createUser).mockResolvedValue(invitation); vi.mocked(authApi.resendInvitation).mockResolvedValue(invitation);
 vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
async function mount() { await act(async () => root.render(<UserManagement />)); }
async function click(label: string, scope: ParentNode = host) { const b = [...scope.querySelectorAll('button')].find(x => x.textContent === label); expect(b, label).toBeTruthy(); await act(async () => b!.click()); }
async function fill(selector: string, value: string) {
 const input = host.querySelector(selector) as HTMLInputElement; expect(input, selector).toBeTruthy();
 const proto = input.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
 Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(input,value);
 await act(async () => { input.dispatchEvent(new Event('input',{bubbles:true})); input.dispatchEvent(new Event('change',{bubbles:true})); });
}
async function submit() { await act(async () => { host.querySelector('form')!.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})); }); }
it('disables destructive and role changes for the current administrator', async () => {
 await mount(); const row = host.querySelectorAll('tbody tr')[1]; expect(row.textContent).toContain('You'); expect(row.querySelector('select')?.disabled).toBe(true); expect([...row.querySelectorAll('button')].find(b => b.textContent === 'Delete')?.disabled).toBe(true);
});
it.each(['manual','preview','sent'] as const)('creates a %s invitation and copies its setup link', async delivery => {
 vi.mocked(authApi.createUser).mockResolvedValue({ ...invitation, delivery }); await mount(); await click('Add user'); await fill('input[type=email]', 'invitee@example.test'); await fill('[role=dialog] select', 'admin'); await submit();
 expect(authApi.createUser).toHaveBeenCalledWith({ email: 'invitee@example.test', role: 'admin' }); expect(host.textContent).toContain('Invitation ready');
 expect(host.textContent).toContain(delivery === 'sent' ? 'Invitation emailed' : delivery === 'preview' ? 'Invitation preview created' : 'send the link manually');
 await click('Copy link'); expect(navigator.clipboard.writeText).toHaveBeenCalledWith(invitation.invitation_url); await click('Done'); expect(host.querySelector('[role=dialog]')).toBeNull();
});
it('keeps the invitation dialog editable after a failed request and clears it on cancel', async () => {
 await mount(); await click('Add user'); await fill('input[type=email]', 'invitee@example.test'); vi.mocked(authApi.createUser).mockRejectedValue(new Error('offline')); await submit(); expect(host.textContent).toContain('Could not create account.'); await click('Cancel'); expect(host.querySelector('[role=dialog]')).toBeNull(); await click('Add user'); expect((host.querySelector('input[type=email]') as HTMLInputElement).value).toBe('');
});
it('updates only the selected access field and reloads server state', async () => {
 await mount(); await fill('tbody tr:first-child select', 'admin'); expect(authApi.updateUserAccess).toHaveBeenLastCalledWith('member', { role: 'admin', disabled: false });
 await click('Active',host.querySelector('tbody tr')!); expect(authApi.updateUserAccess).toHaveBeenLastCalledWith('member', { role: 'editor', disabled: true }); expect(host.textContent).toContain('Access updated for member@example.test');
});
it('reports load and access failures', async () => {
 vi.mocked(authApi.listUsers).mockRejectedValueOnce(new Error('offline')); await mount(); expect(host.querySelector('[role=alert]')?.textContent).toBe('Could not load user accounts.');
 await act(async () => root.render(<div />)); await mount(); vi.mocked(authApi.updateUserAccess).mockRejectedValueOnce(new Error('offline')); await click('Active',host.querySelector('tbody tr')!); expect(host.textContent).toContain('Could not update account.');
});
it.each([false,true])('resets passwords and logs out only when resetting self (%s)', async self => {
 await mount(); const row=host.querySelectorAll('tbody tr')[self ? 1 : 0]; await click('Reset password',row); await fill('input[type=password]','replacement-password'); await submit(); expect(authApi.resetUserPassword).toHaveBeenCalledWith(self ? 'self' : 'member','replacement-password'); expect(state.logout).toHaveBeenCalledTimes(self ? 1 : 0); expect(host.querySelector('[role=dialog]')).toBeNull();
});
it('reports failed password resets and keeps the dialog open', async () => {
 await mount(); await click('Reset password',host.querySelector('tbody tr')!); await fill('input[type=password]','replacement-password'); vi.mocked(authApi.resetUserPassword).mockRejectedValue(new Error('offline')); await submit(); expect(host.textContent).toContain('Could not reset password.'); expect(host.querySelector('[role=dialog]')).toBeTruthy();
});
it('requires a delete confirmation and reloads accounts after successful deletion', async () => {
 await mount(); await click('Delete',host.querySelector('tbody tr')!); expect(authApi.deleteUser).not.toHaveBeenCalled();
 const dialog=host.querySelector('[role=dialog]')!; const confirm=[...dialog.querySelectorAll('button')].find(b=>b.textContent?.includes('Delete'))!; await act(async()=>(confirm as HTMLButtonElement).click()); expect(authApi.deleteUser).toHaveBeenCalledWith('member'); expect(host.querySelector('[role=dialog]')).toBeNull();
});
it('reports a failed account deletion', async () => {
 await mount(); await click('Delete',host.querySelector('tbody tr')!); vi.mocked(authApi.deleteUser).mockRejectedValue(new Error('offline')); const confirm=[...host.querySelectorAll('[role=dialog] button')].find(b=>b.textContent?.includes('Delete'))!; await act(async()=>(confirm as HTMLButtonElement).click()); expect(host.textContent).toContain('Could not delete account.');
});
it('reissues invitations and surfaces failures', async () => {
 vi.mocked(authApi.listUsers).mockResolvedValue([{...member,invited:true}]); await mount(); vi.mocked(authApi.resendInvitation).mockRejectedValueOnce(new Error('offline')); await click('New invite link'); expect(host.textContent).toContain('Could not reissue the invitation.'); await click('New invite link'); expect(authApi.resendInvitation).toHaveBeenCalledWith('member'); expect(host.textContent).toContain('Invitation ready');
});
it('disables invitations in a demo session', async () => {
 state.demo={home_url:'https://example.test'}; vi.mocked(authApi.listUsers).mockResolvedValue([{...member,invited:true}]); await mount(); expect([...host.querySelectorAll('button')].find(b=>b.textContent==='Add user')?.disabled).toBe(true); expect([...host.querySelectorAll('button')].find(b=>b.textContent==='New invite link')?.disabled).toBe(true); expect(host.textContent).toContain('disabled in the demo');
});
