import axios from 'axios';

export interface AuthUser {
  id: string;
  email: string;
  role: 'admin' | 'editor';
}

export interface AuthSession {
  user: AuthUser;
  csrf_token: string;
}

export interface DemoConfig {
  home_url: string;
  signup_url?: string | null;
  cloud_name?: string;
}

export interface AuthStatus {
  demo?: DemoConfig | null;
  setup_required: boolean;
  setup_token_required: boolean;
  authenticated: boolean;
  user?: AuthUser;
}

export interface ManagedUser extends AuthUser {
  disabled: boolean;
  invited: boolean;
  created_at: number;
}

export interface InvitationResult {
  invitation_token: string;
  invitation_url: string;
  invitation_expires_at: number;
  delivery: 'sent' | 'preview' | 'manual';
}

export interface MailStatus {
  transport: 'disabled' | 'file' | 'smtp';
  configured: boolean;
  from: string;
  automatic_delivery: boolean;
}

export interface UserSession {
  id: string;
  user_agent: string;
  created_at: number;
  expires_at: number;
  current: boolean;
}

export interface AuditEntry {
  id: number;
  actor_id: string | null;
  actor_email: string | null;
  action: string;
  target_type: string | null;
  target_id: string | null;
  outcome: 'success' | 'failure';
  ip_address: string | null;
  user_agent: string | null;
  metadata: Record<string, unknown>;
  created_at: number;
}

let csrfToken: string | null = null;
let unauthorizedHandler: (() => void) | null = null;

axios.defaults.withCredentials = true;
axios.interceptors.request.use((config) => {
  const method = config.method?.toLowerCase();
  if (
    csrfToken &&
    method &&
    !['get', 'head', 'options'].includes(method)
  ) {
    config.headers.set('X-CSRF-Token', csrfToken);
  }
  return config;
});
axios.interceptors.response.use(
  (response) => response,
  (error) => {
    if (
      error.response?.status === 401 &&
      !error.config?.url?.endsWith('/auth/login')
    ) {
      csrfToken = null;
      unauthorizedHandler?.();
    }
    return Promise.reject(error);
  }
);

export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

function retainSession(session: AuthSession): AuthSession {
  csrfToken = session.csrf_token;
  return session;
}

export const authApi = {
  status: async (): Promise<AuthStatus> => {
    const response = await axios.get<AuthStatus>('/api/auth/status');
    return response.data;
  },

  me: async (): Promise<AuthSession> => {
    const response = await axios.get<AuthSession>('/api/auth/me');
    return retainSession(response.data);
  },

  setup: async (
    email: string,
    password: string,
    setupToken?: string
  ): Promise<AuthSession> => {
    const response = await axios.post<AuthSession>('/api/auth/setup', {
      email,
      password,
      setup_token: setupToken,
    });
    return retainSession(response.data);
  },

  login: async (email: string, password: string): Promise<AuthSession> => {
    const response = await axios.post<AuthSession>('/api/auth/login', {
      email,
      password,
    });
    return retainSession(response.data);
  },

  requestPasswordRecovery: async (email: string): Promise<void> => {
    await axios.post('/api/auth/password-recovery', { email });
  },

  completePasswordRecovery: async (
    token: string,
    password: string
  ): Promise<void> => {
    await axios.post(
      `/api/auth/password-recovery/${encodeURIComponent(token)}`,
      { password }
    );
  },

  logout: async (): Promise<void> => {
    await axios.post('/api/auth/logout');
    csrfToken = null;
  },

  changePassword: async (
    currentPassword: string,
    newPassword: string
  ): Promise<void> => {
    const response = await axios.put<AuthSession>('/api/auth/password', {
      current_password: currentPassword,
      new_password: newPassword,
    });
    retainSession(response.data);
  },

  listSessions: async (): Promise<UserSession[]> => {
    const response = await axios.get<UserSession[]>('/api/auth/sessions');
    return response.data;
  },

  revokeSession: async (id: string): Promise<void> => {
    await axios.delete(`/api/auth/sessions/${id}`);
  },

  logoutAllDevices: async (): Promise<void> => {
    await axios.delete('/api/auth/sessions');
    csrfToken = null;
  },

  mailStatus: async (): Promise<MailStatus> => {
    const response = await axios.get<MailStatus>('/api/auth/mail');
    return response.data;
  },

  sendTestEmail: async (): Promise<{ sent_to: string }> => {
    const response = await axios.post<{ sent_to: string }>(
      '/api/auth/mail/test'
    );
    return response.data;
  },

  auditLog: async (filters?: {
    action?: string;
    outcome?: AuditEntry['outcome'] | '';
    actor?: string;
    beforeId?: number;
    limit?: number;
  }): Promise<AuditEntry[]> => {
    const response = await axios.get<AuditEntry[]>('/api/auth/audit-log', {
      params: {
        action: filters?.action || undefined,
        outcome: filters?.outcome || undefined,
        actor: filters?.actor || undefined,
        before_id: filters?.beforeId,
        limit: filters?.limit ?? 50,
      },
    });
    return response.data;
  },

  listUsers: async (): Promise<ManagedUser[]> => {
    const response = await axios.get<ManagedUser[]>('/api/auth/users');
    return response.data;
  },

  createUser: async (input: {
    email: string;
    role: AuthUser['role'];
  }): Promise<ManagedUser & InvitationResult> => {
    const response = await axios.post<ManagedUser & InvitationResult>(
      '/api/auth/users',
      input
    );
    return response.data;
  },

  resendInvitation: async (id: string): Promise<InvitationResult> => {
    const response = await axios.post<InvitationResult>(
      `/api/auth/users/${id}/invitation`
    );
    return response.data;
  },

  acceptInvitation: async (
    token: string,
    password: string
  ): Promise<AuthSession> => {
    const response = await axios.post<AuthSession>(
      `/api/auth/invitations/${encodeURIComponent(token)}/accept`,
      { password }
    );
    return retainSession(response.data);
  },

  invitationDetails: async (token: string): Promise<{ email: string }> => {
    const response = await axios.get<{ email: string }>(
      `/api/auth/invitations/${encodeURIComponent(token)}`
    );
    return response.data;
  },

  updateUserAccess: async (
    id: string,
    input: { role: AuthUser['role']; disabled: boolean }
  ): Promise<void> => {
    await axios.put(`/api/auth/users/${id}`, input);
  },

  resetUserPassword: async (id: string, password: string): Promise<void> => {
    await axios.put(`/api/auth/users/${id}/password`, { password });
  },

  deleteUser: async (id: string): Promise<void> => {
    await axios.delete(`/api/auth/users/${id}`);
  },
};
