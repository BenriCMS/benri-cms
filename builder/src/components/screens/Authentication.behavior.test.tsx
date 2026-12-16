// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import AuthScreen from './AuthScreen';
import AcceptInvitationScreen from './AcceptInvitationScreen';
import PasswordRecoveryScreen from './PasswordRecoveryScreen';
import { authApi } from '../../api/auth';

const auth = vi.hoisted(() => ({ setupRequired: false, setupTokenRequired: false, login: vi.fn(), setup: vi.fn(), refreshSession: vi.fn() }));
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../../i18n', () => ({ useI18n: () => ({ text: (s: string) => s }) }));
vi.mock('../../api/auth', () => ({ authApi: { invitationDetails: vi.fn(), acceptInvitation: vi.fn(), requestPasswordRecovery: vi.fn(), completePasswordRecovery: vi.fn() } }));
let root: Root; let host: HTMLDivElement;
function Location() { return <output>{useLocation().pathname}</output>; }
beforeEach(() => {
 vi.resetAllMocks(); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
 auth.setupRequired = false; auth.setupTokenRequired = false;
 vi.mocked(authApi.invitationDetails).mockResolvedValue({ email: 'invited@example.test' } as any);
 host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });
async function mount(Component: typeof AuthScreen, path = '/') { await act(async () => root.render(<MemoryRouter initialEntries={[path]}><Component /><Location /></MemoryRouter>)); }
async function change(selector: string, value: string, index = 0) {
 const input = host.querySelectorAll<HTMLInputElement>(selector)[index]!; expect(input).not.toBeNull();
 Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
 await act(async () => input.dispatchEvent(new Event('input', { bubbles: true })));
}
async function submit() { await act(async () => host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))); }
const serverError = (error?: string) => ({ isAxiosError: true, response: { data: { error } } });

it('signs in with entered credentials and prevents repeat submission while pending', async () => {
 let finish!: () => void; auth.login.mockReturnValue(new Promise<void>(resolve => { finish = resolve; }));
 await mount(AuthScreen); await change('input[type=email]', 'editor@example.test'); await change('input[type=password]', 'saved password');
 await submit(); expect(auth.login).toHaveBeenCalledWith('editor@example.test', 'saved password');
 expect(host.querySelector<HTMLButtonElement>('button[type=submit]')!.disabled).toBe(true);
 expect(host.querySelector('a')!.getAttribute('href')).toBe('/forgot-password');
 await act(async () => finish()); expect(host.querySelector<HTMLButtonElement>('button[type=submit]')!.disabled).toBe(false);
});
it('validates administrator confirmation and passes deployment token only during setup', async () => {
 auth.setupRequired = true; auth.setupTokenRequired = true; await mount(AuthScreen);
 await change('input[type=email]', 'admin@example.test'); await change('input[autocomplete=off]', 'deployment-token');
 await change('input[autocomplete=new-password]', 'A different setup password'); await submit();
 expect(host.querySelector('[role=alert]')!.textContent).toBe('Passwords do not match.'); expect(auth.setup).not.toHaveBeenCalled();
 await change('input[autocomplete=new-password]', 'A different setup password', 1); await submit();
 expect(auth.setup).toHaveBeenCalledWith('admin@example.test', 'A different setup password', 'deployment-token'); expect(auth.login).not.toHaveBeenCalled();
});
it('allows local setup without a deployment token', async () => {
 auth.setupRequired = true; await mount(AuthScreen); await change('input[type=email]', 'admin@example.test'); await change('input[type=password]', 'A long setup password'); await change('input[type=password]', 'A long setup password', 1); await submit(); expect(auth.setup).toHaveBeenCalledWith('admin@example.test', 'A long setup password', undefined);
});
for (const [failure, message] of [[serverError('Account locked'), 'Account locked'], [serverError(), 'Unable to sign in.'], [new Error('private'), 'Unable to sign in.']] as const) {
 it(`shows a safe sign-in error: ${message}`, async () => {
  auth.login.mockRejectedValueOnce(failure); await mount(AuthScreen); await submit();
  expect(host.querySelector('[role=alert]')!.textContent).toBe(message); expect(host.querySelector<HTMLButtonElement>('button')!.disabled).toBe(false);
 });
}
it('rejects incomplete invitation URLs without requesting details', async () => {
 await mount(AcceptInvitationScreen); expect(authApi.invitationDetails).not.toHaveBeenCalled();
 expect(host.textContent).toContain('invitation link is incomplete'); expect(host.querySelector<HTMLButtonElement>('button')!.disabled).toBe(true);
 await submit(); expect(authApi.acceptInvitation).not.toHaveBeenCalled();
});
it('activates the invited account, refreshes the session and navigates home', async () => {
 await mount(AcceptInvitationScreen, '/accept-invitation?token=invitation-token');
 expect(authApi.invitationDetails).toHaveBeenCalledWith('invitation-token'); expect(host.querySelector<HTMLInputElement>('input[type=email]')!.value).toBe('invited@example.test');
 await change('input[type=password]', 'A mismatched invitation password'); await submit(); expect(authApi.acceptInvitation).not.toHaveBeenCalled();
 await change('input[type=password]', 'A mismatched invitation password', 1);
 await submit(); expect(authApi.acceptInvitation).toHaveBeenCalledWith('invitation-token', 'A mismatched invitation password'); expect(auth.refreshSession).toHaveBeenCalledOnce(); expect(host.querySelector('output')!.textContent).toBe('/');
});
for (const failure of [serverError('Expired invitation'), serverError(), new Error('offline')]) {
 it('reports invitation lookup failures without enabling activation', async () => {
  vi.mocked(authApi.invitationDetails).mockRejectedValueOnce(failure); await mount(AcceptInvitationScreen, '/accept-invitation?token=expired');
  expect(host.querySelector('[role=alert]')).not.toBeNull(); expect(host.querySelector<HTMLButtonElement>('button')!.disabled).toBe(true);
 });
}
it('preserves an invitation draft after activation failure for retry', async () => {
 vi.mocked(authApi.acceptInvitation).mockRejectedValueOnce(serverError('Already used')); await mount(AcceptInvitationScreen, '/accept-invitation?token=used');
 await change('input[type=password]', 'A long invited password'); await change('input[type=password]', 'A long invited password', 1); await submit(); expect(host.textContent).toContain('Already used'); expect(auth.refreshSession).not.toHaveBeenCalled(); await submit(); expect(auth.refreshSession).toHaveBeenCalledOnce();
});
it('requests recovery without revealing whether the email exists', async () => {
 await mount(PasswordRecoveryScreen); await change('input[type=email]', 'unknown@example.test'); await submit();
 expect(authApi.requestPasswordRecovery).toHaveBeenCalledWith('unknown@example.test'); expect(host.querySelector('[role=status]')!.textContent).toContain('If an eligible account exists'); expect(host.querySelector('button')).toBeNull();
});
it('validates password confirmation and consumes the recovery token once', async () => {
 await mount(PasswordRecoveryScreen, '/reset-password?token=reset-token'); await change('input[type=password]', 'a different password'); await submit();
 expect(authApi.completePasswordRecovery).not.toHaveBeenCalled(); expect(host.textContent).toContain('Passwords do not match');
 await change('input[type=password]', 'a different password', 1); await submit(); expect(authApi.completePasswordRecovery).toHaveBeenCalledWith('reset-token', 'a different password');
 expect(host.textContent).toContain('Your password has been updated'); expect(host.querySelector('input[type=password]')).toBeNull();
});
for (const failure of [serverError('Reset link expired'), serverError(), new Error('offline')]) {
 it('keeps recovery failures retryable', async () => {
  vi.mocked(authApi.requestPasswordRecovery).mockRejectedValueOnce(failure); await mount(PasswordRecoveryScreen); await submit();
  expect(host.querySelector('[role=alert]')).not.toBeNull(); expect(host.querySelector<HTMLButtonElement>('button')!.disabled).toBe(false);
  await submit(); expect(host.querySelector('[role=alert]')).toBeNull(); expect(host.querySelector('[role=status]')).not.toBeNull();
 });
}
