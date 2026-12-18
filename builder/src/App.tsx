import { useI18n } from './i18n';
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  useLocation,
} from 'react-router-dom';
import { lazy, ReactNode, Suspense, useState } from 'react';
import { ThemeProvider } from './contexts/ThemeContext';
import { AdminPreferencesProvider } from './contexts/AdminPreferencesContext';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { DemoModeContext } from './contexts/DemoModeContext';
import AdminSidebar from './components/layout/AdminSidebar';
import DemoNotice from './components/layout/DemoNotice';
import AuthScreen from './components/screens/AuthScreen';
import AcceptInvitationScreen from './components/screens/AcceptInvitationScreen';
import PasswordRecoveryScreen from './components/screens/PasswordRecoveryScreen';
import './App.css';

// Lazy load components for code splitting
const Dashboard = lazy(() => import('./components/screens/Dashboard'));
const PageEditor = lazy(() => import('./components/editor/PageEditor'));
const PageList = lazy(() => import('./components/screens/PageList'));
const Settings = lazy(() => import('./components/screens/Settings'));
const AdminSettings = lazy(() => import('./components/screens/AdminSettings'));
const CollectionEditor = lazy(
  () => import('./components/content/CollectionEditor')
);
const Plugins = lazy(() => import('./components/screens/Plugins'));
const CookieConsentSettings = lazy(
  () => import('./components/screens/CookieConsentSettings')
);
const SeoSettings = lazy(() => import('./components/screens/SeoSettings'));
const MediaLibrary = lazy(() => import('./components/screens/MediaLibrary'));
const Support = lazy(() => import('./components/screens/Support'));

function AdministratorOnly({ children }: { children: ReactNode }) {
  const { text } = useI18n();
  const { user } = useAuth();
  if (user?.role === 'admin') return children;

  return (
    <section className="access-denied" role="alert">
      <span className="access-denied-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24">
          <path d="M7 10V7a5 5 0 0 1 10 0v3M5 10h14v11H5zM12 14v3" />
        </svg>
      </span>
      <p className="settings-eyebrow">{text('Restricted area')}</p>
      <h1>{text('Administrator access required')}</h1>
      <p>
        {text(
          'Your editor account can manage content, but this area changes CMS-wide configuration.'
        )}
      </p>
    </section>
  );
}

function AdminApp() {
  const { text } = useI18n();
  const { user, demo, loading, initializationError, retryInitialization } = useAuth();
  const location = useLocation();
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  if (loading) {
    return <div className="loading-screen">{text('Loading BenriCMS…')}</div>;
  }

  if (initializationError) {
    return (
      <main className="auth-screen">
        <section className="auth-card" aria-labelledby="connection-title">
          <div className="auth-brand" aria-hidden="true">
            B
          </div>
          <p className="auth-eyebrow">BenriCMS</p>
          <h1 id="connection-title">{text('Unable to connect')}</h1>
          <p className="auth-intro">{text(initializationError)}</p>
          <button
            type="button"
            className="auth-primary-button"
            onClick={retryInitialization}
          >
            {text('Try again')}
          </button>
        </section>
      </main>
    );
  }

  if (!user) {
    if (location.pathname === '/accept-invite') {
      return <AcceptInvitationScreen />;
    }
    if (
      location.pathname === '/forgot-password' ||
      location.pathname === '/reset-password'
    ) {
      return <PasswordRecoveryScreen />;
    }
    return <AuthScreen />;
  }

  return (
    <DemoModeContext.Provider value={Boolean(demo)}>
    <div className="app">
      <AdminSidebar
        mobileOpen={mobileSidebarOpen}
        onMobileClose={() => setMobileSidebarOpen(false)}
      />
      <div className="app-workspace">
        <DemoNotice />
        <header className="mobile-header">
          <button
            type="button"
            className="mobile-menu-button"
            onClick={() => setMobileSidebarOpen(true)}
            aria-label={text('Open navigation')}
            aria-expanded={mobileSidebarOpen}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
          </button>
          <span className="mobile-brand-mark" aria-hidden="true">
            B
          </span>
          <span className="mobile-brand-name">BenriCMS</span>
        </header>
        <main className="main-content">
          <Suspense
            fallback={
              <div className="loading-screen">{text('Loading...')}</div>
            }
          >
            <Routes>
              <Route path="/" element={<Dashboard />} />
              <Route path="/pages" element={<PageList />} />
              <Route path="/pages/:id" element={<PageEditor />} />
              <Route path="/pages/new" element={<PageEditor />} />
              <Route path="/blog" element={<CollectionEditor />} />
              <Route path="/media" element={<MediaLibrary />} />
              <Route
                path="/content"
                element={<Navigate to="/blog" replace />}
              />
              <Route path="/data" element={<Navigate to="/blog" replace />} />
              <Route
                path="/plugins"
                element={
                  <AdministratorOnly>
                    <Plugins />
                  </AdministratorOnly>
                }
              />
              <Route
                path="/plugins/cookie-consent"
                element={<CookieConsentSettings />}
              />
              <Route
                path="/plugins/seo"
                element={
                  <AdministratorOnly>
                    <SeoSettings />
                  </AdministratorOnly>
                }
              />
              <Route
                path="/settings"
                element={
                  <Navigate
                    to={
                      user.role === 'admin'
                        ? '/settings/site'
                        : '/settings/admin'
                    }
                    replace
                  />
                }
              />
              <Route
                path="/settings/site"
                element={
                  <AdministratorOnly>
                    <Settings />
                  </AdministratorOnly>
                }
              />
              <Route path="/settings/admin" element={<AdminSettings />} />
              <Route path="/support" element={<Support />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </main>
      </div>
    </div>
    </DemoModeContext.Provider>
  );
}

function App() {
  return (
    <AuthProvider>
      <AdminPreferencesProvider>
        <ThemeProvider>
          <BrowserRouter basename="/admin">
            <AdminApp />
          </BrowserRouter>
        </ThemeProvider>
      </AdminPreferencesProvider>
    </AuthProvider>
  );
}

export default App;
