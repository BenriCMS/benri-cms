import { ReactNode, useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { TranslationKey, useI18n } from '../../i18n';
import './AdminSidebar.css';

type IconName =
  | 'dashboard'
  | 'pages'
  | 'data'
  | 'media'
  | 'plugins'
  | 'settings'
  | 'support'
  | 'logout';

const NAV_ITEMS: {
  to: string;
  label: string;
  labelKey: TranslationKey;
  icon: IconName;
  end?: boolean;
  adminOnly?: boolean;
}[] = [
  {
    to: '/',
    label: 'Dashboard',
    labelKey: 'nav.dashboard',
    icon: 'dashboard',
    end: true,
  },
  { to: '/pages', label: 'Pages', labelKey: 'nav.pages', icon: 'pages' },
  { to: '/blog', label: 'Blog', labelKey: 'nav.blog', icon: 'data' },
  { to: '/media', label: 'Media', labelKey: 'nav.media', icon: 'media' },
  {
    to: '/plugins',
    label: 'Plugins',
    labelKey: 'nav.plugins',
    icon: 'plugins',
    adminOnly: true,
  },
];

function NavIcon({ name }: { name: IconName }) {
  const paths: Record<IconName, ReactNode> = {
    dashboard: (
      <>
        <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" />
        <rect x="13.5" y="3.5" width="7" height="7" rx="1.5" />
        <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" />
        <rect x="13.5" y="13.5" width="7" height="7" rx="1.5" />
      </>
    ),
    pages: (
      <>
        <path d="M7 3.5h7l4 4V20.5H7z" />
        <path d="M14 3.5v4h4M10 12h5M10 16h5" />
      </>
    ),
    data: (
      <>
        <ellipse cx="12" cy="5.5" rx="7.5" ry="3" />
        <path d="M4.5 5.5v6c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3v-6M4.5 11.5v6c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3v-6" />
      </>
    ),
    media: (
      <>
        <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
        <circle cx="15.5" cy="9" r="1.5" />
        <path d="m5.5 17 4.5-4.5 3 3 2-2 3.5 3.5" />
      </>
    ),
    plugins: (
      <path d="M8.5 3.5v4M15.5 3.5v4M6 7.5h12v3a6 6 0 0 1-6 6v4M9 20.5h6" />
    ),
    settings: (
      <>
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.8 1.8 0 0 0 .36 2l.06.06-2.76 2.76-.06-.06a1.8 1.8 0 0 0-2-.36 1.8 1.8 0 0 0-1.1 1.64v.1H10v-.1A1.8 1.8 0 0 0 8.9 19.4a1.8 1.8 0 0 0-2 .36l-.06.06-2.76-2.76.06-.06a1.8 1.8 0 0 0 .36-2A1.8 1.8 0 0 0 2.86 13.9h-.1V10h.1A1.8 1.8 0 0 0 4.5 8.9a1.8 1.8 0 0 0-.36-2l-.06-.06 2.76-2.76.06.06a1.8 1.8 0 0 0 2 .36A1.8 1.8 0 0 0 10 2.86v-.1h3.9v.1A1.8 1.8 0 0 0 15 4.5a1.8 1.8 0 0 0 2-.36l.06-.06 2.76 2.76-.06.06a1.8 1.8 0 0 0-.36 2 1.8 1.8 0 0 0 1.64 1.1h.1v3.9h-.1A1.8 1.8 0 0 0 19.4 15Z" />
      </>
    ),
    support: (
      <>
        <circle cx="12" cy="12" r="8.5" />
        <path d="M9.7 9.4a2.5 2.5 0 0 1 4.85.85c0 1.85-2.55 2.05-2.55 3.55M12 17.2h.01" />
      </>
    ),
    logout: (
      <>
        <path d="M10 4.5H6.5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2H10M14.5 8l4 4-4 4M8.5 12h10" />
      </>
    ),
  };

  return (
    <svg className="admin-nav-icon" viewBox="0 0 24 24" aria-hidden="true">
      {paths[name]}
    </svg>
  );
}

interface AdminSidebarProps {
  mobileOpen: boolean;
  onMobileClose: () => void;
}

export default function AdminSidebar({
  mobileOpen,
  onMobileClose,
}: AdminSidebarProps) {
  const [collapsed, setCollapsed] = useState(
    () => localStorage.getItem('cms-sidebar-collapsed') === 'true'
  );
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const location = useLocation();
  const { user, logout } = useAuth();
  const { t } = useI18n();

  useEffect(() => {
    onMobileClose();
    setAccountMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!accountMenuOpen) return;

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setAccountMenuOpen(false);
    };

    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [accountMenuOpen]);

  const toggleCollapsed = () => {
    setAccountMenuOpen(false);
    setCollapsed((current) => {
      const next = !current;
      localStorage.setItem('cms-sidebar-collapsed', String(next));
      return next;
    });
  };

  return (
    <>
      <button
        type="button"
        className={`admin-sidebar-backdrop ${mobileOpen ? 'is-visible' : ''}`}
        onClick={onMobileClose}
        aria-label={t('nav.close', 'Close navigation')}
        tabIndex={mobileOpen ? 0 : -1}
      />
      <aside
        className={`admin-sidebar ${collapsed ? 'is-collapsed' : ''} ${mobileOpen ? 'is-mobile-open' : ''}`}
      >
        <div className="admin-sidebar-header">
          <div className="admin-brand">
            <span className="admin-brand-mark" aria-hidden="true">
              B
            </span>
            <span className="admin-brand-copy">
              <strong>BenriCMS</strong>
              <small>{t('brand.panel', 'Admin panel')}</small>
            </span>
          </div>
          <button
            type="button"
            className="admin-sidebar-collapse"
            onClick={toggleCollapsed}
            aria-label={
              collapsed
                ? t('nav.expand', 'Expand navigation')
                : t('nav.collapse', 'Collapse navigation')
            }
            title={
              collapsed
                ? t('nav.expand', 'Expand navigation')
                : t('nav.collapse', 'Collapse navigation')
            }
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d={collapsed ? 'm9 6 6 6-6 6' : 'm15 6-6 6 6 6'} />
            </svg>
          </button>
        </div>

        <nav
          className="admin-navigation"
          aria-label={t('nav.main', 'Main navigation')}
        >
          {NAV_ITEMS.filter(
            (item) => !item.adminOnly || user?.role === 'admin'
          ).map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `admin-nav-link ${isActive ? 'admin-nav-link--active' : ''}`
              }
              title={collapsed ? t(item.labelKey, item.label) : undefined}
            >
              <NavIcon name={item.icon} />
              <span>{t(item.labelKey, item.label)}</span>
            </NavLink>
          ))}
        </nav>

        <div className="admin-sidebar-footer">
          <aside
            className={`admin-account-drawer ${accountMenuOpen ? 'admin-account-drawer--open' : ''}`}
            aria-hidden={!accountMenuOpen}
            aria-label={t('account.menu', 'Account menu')}
          >
            <div className="admin-account-drawer-header">
              <strong>{t('account.menu', 'Account')}</strong>
              <button
                type="button"
                className="admin-account-drawer-close"
                onClick={() => setAccountMenuOpen(false)}
                aria-label={t('account.close', 'Close account menu')}
              >
                ×
              </button>
            </div>
            <nav
              className="admin-account-drawer-menu"
              aria-label={t('account.actions', 'Account actions')}
            >
              <NavLink
                to="/settings/admin"
                className={({ isActive }) =>
                  `admin-account-drawer-link ${isActive ? 'admin-account-drawer-link--active' : ''}`
                }
                tabIndex={accountMenuOpen ? 0 : -1}
              >
                <NavIcon name="settings" />
                <span>
                  <strong>{t('account.settings', 'Admin settings')}</strong>
                  <small>
                    {t(
                      'account.settingsHint',
                      'Appearance, language and region'
                    )}
                  </small>
                </span>
              </NavLink>
              <NavLink
                to="/support"
                className={({ isActive }) =>
                  `admin-account-drawer-link ${isActive ? 'admin-account-drawer-link--active' : ''}`
                }
                tabIndex={accountMenuOpen ? 0 : -1}
              >
                <NavIcon name="support" />
                <span>
                  <strong>{t('account.support', 'Support')}</strong>
                  <small>
                    {t('account.supportHint', 'Help and troubleshooting')}
                  </small>
                </span>
              </NavLink>
              <button
                type="button"
                className="admin-account-drawer-link admin-account-drawer-link--logout"
                tabIndex={accountMenuOpen ? 0 : -1}
                onClick={() => void logout()}
              >
                <NavIcon name="logout" />
                <span>
                  <strong>{t('account.logout', 'Log out')}</strong>
                  <small>{t('account.logoutHint', 'End this session')}</small>
                </span>
              </button>
            </nav>
          </aside>
          <div className="admin-account">
            <span className="admin-avatar" aria-hidden="true">
              {user?.email.charAt(0).toUpperCase()}
            </span>
            <span className="admin-account-copy">
              <strong>{user?.email}</strong>
              <small>
                {user?.role === 'admin'
                  ? t('role.admin', 'Administrator')
                  : t('role.editor', 'Editor')}
              </small>
            </span>
            <button
              type="button"
              className={`admin-account-menu ${accountMenuOpen ? 'admin-account-menu--open' : ''}`}
              aria-label={t('account.options', 'Account options')}
              title={t('account.options', 'Account options')}
              aria-haspopup="menu"
              aria-expanded={accountMenuOpen}
              onClick={() => setAccountMenuOpen((open) => !open)}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="5" cy="12" r="1.5" />
                <circle cx="12" cy="12" r="1.5" />
                <circle cx="19" cy="12" r="1.5" />
              </svg>
            </button>
          </div>
        </div>
      </aside>
      <button
        type="button"
        className={`admin-account-drawer-backdrop ${accountMenuOpen ? 'is-visible' : ''}`}
        onClick={() => setAccountMenuOpen(false)}
        aria-label={t('account.close', 'Close account menu')}
        tabIndex={accountMenuOpen ? 0 : -1}
      />
    </>
  );
}
