import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import axios, { AxiosError, AxiosHeaders, type InternalAxiosRequestConfig } from 'axios';
import { authApi, setUnauthorizedHandler } from './auth';

const session = { user: { id: 'editor', email: 'editor@example.test', role: 'editor' }, csrf_token: 'csrf-fixture' };
let requests: InternalAxiosRequestConfig[];
let responseData: unknown;
let status: number;
const originalAdapter = axios.defaults.adapter;
beforeEach(() => {
  requests = [];
  responseData = session;
  status = 200;
  axios.defaults.adapter = async (config) => {
    requests.push(config);
    const response = { data: responseData, status, statusText: '', headers: new AxiosHeaders(), config };
    if (status >= 400) throw new AxiosError('request failed', '', config, undefined, response);
    return response;
  };
});
afterEach(async () => {
  status = 200;
  await authApi.logout();
  setUnauthorizedHandler(null);
  axios.defaults.adapter = originalAdapter;
});

describe('session and CSRF transport', () => {
  it('retains the token from login and sends it only with mutating requests', async () => {
    await expect(authApi.login('editor@example.test', 'fixture-password')).resolves.toEqual(session);
    expect(JSON.parse(requests[0].data)).toEqual({ email: 'editor@example.test', password: 'fixture-password' });
    await authApi.status();
    expect(requests[1].headers.get('X-CSRF-Token')).toBeUndefined();
    await authApi.updateUserAccess('member', { role: 'editor', disabled: true });
    expect(requests[2].headers.get('X-CSRF-Token')).toBe('csrf-fixture');
    expect(requests[2].withCredentials).toBe(true);
    await authApi.logout();
    await authApi.sendTestEmail();
    expect(requests[requests.length - 1]?.headers.get('X-CSRF-Token')).toBeUndefined();
  });

  it('retains tokens after setup, session refresh, invitations and password changes', async () => {
    for (const action of [
      () => authApi.setup('admin@example.test', 'password', 'setup-fixture'),
      () => authApi.me(),
      () => authApi.acceptInvitation('invite /?', 'password'),
      () => authApi.changePassword('old', 'new'),
    ]) {
      await action();
      await authApi.sendTestEmail();
      expect(requests[requests.length - 1]?.headers.get('X-CSRF-Token')).toBe('csrf-fixture');
    }
    expect(requests.find(r => r.url?.includes('/invitations/'))?.url).toBe('/api/auth/invitations/invite%20%2F%3F/accept');
    await authApi.logoutAllDevices();
    await authApi.sendTestEmail();
    expect(requests[requests.length - 1]?.headers.get('X-CSRF-Token')).toBeUndefined();
  });

  it('invalidates an expired session but preserves login failures as login errors', async () => {
    const unauthorized = vi.fn();
    setUnauthorizedHandler(unauthorized);
    await authApi.login('editor@example.test', 'password');
    status = 401;
    await expect(authApi.login('editor@example.test', 'wrong')).rejects.toThrow();
    expect(unauthorized).not.toHaveBeenCalled();
    await expect(authApi.listUsers()).rejects.toThrow();
    expect(unauthorized).toHaveBeenCalledOnce();
    status = 200;
    await authApi.sendTestEmail();
    expect(requests[requests.length - 1]?.headers.get('X-CSRF-Token')).toBeUndefined();
  });

  it('does not log the user out for nonauthentication errors', async () => {
    const unauthorized = vi.fn();
    setUnauthorizedHandler(unauthorized);
    status = 403;
    await expect(authApi.listUsers()).rejects.toThrow();
    expect(unauthorized).not.toHaveBeenCalled();
  });
});

it('encodes recovery and invitation tokens and preserves audit filters', async () => {
  await authApi.requestPasswordRecovery('editor@example.test');
  expect(JSON.parse(requests[0].data)).toEqual({ email: 'editor@example.test' });
  await authApi.completePasswordRecovery('token /?', 'new password');
  expect(requests[1].url).toBe('/api/auth/password-recovery/token%20%2F%3F');
  expect(JSON.parse(requests[1].data)).toEqual({ password: 'new password' });
  await authApi.invitationDetails('invite /?');
  expect(requests[2].url).toBe('/api/auth/invitations/invite%20%2F%3F');
  await authApi.auditLog({ action: 'user.delete', outcome: 'failure', actor: 'admin', beforeId: 12, limit: 10 });
  expect(requests[3].params).toEqual({ action: 'user.delete', outcome: 'failure', actor: 'admin', before_id: 12, limit: 10 });
  await authApi.auditLog();
  expect(requests[4].params.limit).toBe(50);
});

it('uses the user and session management endpoints with their payloads', async () => {
  responseData = [{ id: 'member' }];
  await expect(authApi.listUsers()).resolves.toEqual(responseData);
  await expect(authApi.listSessions()).resolves.toEqual(responseData);
  await expect(authApi.mailStatus()).resolves.toEqual(responseData);
  await expect(authApi.createUser({ email: 'member@example.test', role: 'editor' })).resolves.toEqual(responseData);
  expect(JSON.parse(requests[requests.length - 1]!.data)).toEqual({ email: 'member@example.test', role: 'editor' });
  await expect(authApi.resendInvitation('member')).resolves.toEqual(responseData);
  expect(requests[requests.length - 1]?.url).toBe('/api/auth/users/member/invitation');
  await authApi.resetUserPassword('member', 'replacement');
  expect(JSON.parse(requests[requests.length - 1]!.data)).toEqual({ password: 'replacement' });
  await authApi.deleteUser('member');
  expect(requests[requests.length - 1]?.url).toBe('/api/auth/users/member');
  expect(requests[requests.length - 1]?.method).toBe('delete');
  await authApi.revokeSession('other-session');
  expect(requests[requests.length - 1]?.url).toBe('/api/auth/sessions/other-session');
});
