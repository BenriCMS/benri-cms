import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  AuthUser,
  type DemoConfig,
  authApi,
  setUnauthorizedHandler,
} from '../api/auth';

interface AuthContextValue {
  demo: DemoConfig | null;
  user: AuthUser | null;
  loading: boolean;
  initializationError: string | null;
  setupRequired: boolean;
  setupTokenRequired: boolean;
  retryInitialization: () => void;
  refreshSession: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  setup: (
    email: string,
    password: string,
    setupToken?: string
  ) => Promise<void>;
  logout: () => Promise<void>;
  logoutAllDevices: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [demo, setDemo] = useState<DemoConfig | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [initializationError, setInitializationError] = useState<string | null>(
    null
  );
  const [setupRequired, setSetupRequired] = useState(false);
  const [setupTokenRequired, setSetupTokenRequired] = useState(false);
  const [initializationAttempt, setInitializationAttempt] = useState(0);

  useEffect(() => {
    setUnauthorizedHandler(() => setUser(null));
    let active = true;

    setLoading(true);
    setInitializationError(null);
    authApi
      .status()
      .then(async (status) => {
        if (!active) return;
        setDemo(status.demo || null);
        setSetupRequired(status.setup_required);
        setSetupTokenRequired(status.setup_token_required);
        if (status.authenticated) {
          const session = await authApi.me();
          if (active) setUser(session.user);
        }
      })
      .catch(() => {
        if (active) {
          setUser(null);
          setInitializationError(
            'The CMS core could not be reached. Start or restart the core server, then try again.'
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      setUnauthorizedHandler(null);
    };
  }, [initializationAttempt]);

  const retryInitialization = useCallback(() => {
    setInitializationAttempt((attempt) => attempt + 1);
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const session = await authApi.login(email, password);
    setUser(session.user);
  }, []);

  const setup = useCallback(async (
    email: string,
    password: string,
    setupToken?: string
  ) => {
    const session = await authApi.setup(email, password, setupToken);
    setSetupRequired(false);
    setSetupTokenRequired(false);
    setUser(session.user);
  }, []);

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } catch {
      // Always clear the local identity, including when the server-side session
      // was already revoked by a password or role change.
    } finally {
      setUser(null);
    }
  }, []);

  const refreshSession = useCallback(async () => {
    const session = await authApi.me();
    setUser(session.user);
  }, []);

  const logoutAllDevices = useCallback(async () => {
    try {
      await authApi.logoutAllDevices();
    } finally {
      setUser(null);
    }
  }, []);

  const value = useMemo(
    () => ({
      demo,
      user,
      loading,
      initializationError,
      setupRequired,
      setupTokenRequired,
      retryInitialization,
      refreshSession,
      login,
      setup,
      logout,
      logoutAllDevices,
    }),
    [
      demo,
      user,
      loading,
      initializationError,
      setupRequired,
      setupTokenRequired,
      retryInitialization,
      refreshSession,
      login,
      setup,
      logout,
      logoutAllDevices,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return context;
}
