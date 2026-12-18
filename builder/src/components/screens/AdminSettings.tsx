import { NativeSelect } from '../ui/primitives';
import { useI18n } from '../../i18n';
import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAdminPreferences } from '../../contexts/AdminPreferencesContext';
import { useAuth } from '../../contexts/AuthContext';
import UserManagement from '../settings/UserManagement';
import SecuritySettings from '../settings/SecuritySettings';
import './Settings.css';

const LANGUAGES = [
  { value: 'en', label: 'English' },
  { value: 'pl', label: 'Polski' },
  { value: 'de', label: 'Deutsch' },
  { value: 'fr', label: 'Français' },
  { value: 'es', label: 'Español' },
] as const;

const DATE_FORMATS = [
  { value: 'system', label: 'Use language default' },
  { value: 'day-month-year', label: '25/06/2026' },
  { value: 'month-day-year', label: '06/25/2026' },
  { value: 'year-month-day', label: '2026-06-25' },
] as const;

export default function AdminSettings() {
  const { text } = useI18n();
  const { user, demo } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedSection = searchParams.get('section');
  const section =
    !demo && requestedSection === 'users' && user?.role === 'admin'
      ? 'users'
      : !demo && requestedSection === 'security'
        ? 'security'
        : 'preferences';
  const { preferences, resolvedColorMode, updatePreferences } =
    useAdminPreferences();
  const timezones = useMemo(() => {
    try {
      const intlWithSupportedValues = Intl as typeof Intl & {
        supportedValuesOf?: (key: 'timeZone') => string[];
      };
      return (
        intlWithSupportedValues.supportedValuesOf?.('timeZone') ?? [
          'UTC',
          'Europe/Warsaw',
          'Europe/London',
          'America/New_York',
          'America/Los_Angeles',
        ]
      );
    } catch {
      return [
        'UTC',
        'Europe/Warsaw',
        'Europe/London',
        'America/New_York',
        'America/Los_Angeles',
      ];
    }
  }, []);

  return (
    <div className="settings admin-settings-page">
      <div className="admin-settings-shell">
        <aside
          className="admin-settings-navigation"
          aria-label={text('Admin settings')}
        >
          <div className="admin-settings-navigation-heading">
            <span className="settings-eyebrow">BenriCMS</span>
            <h2>{text('Settings')}</h2>
          </div>
          <div className="admin-settings-navigation-group">
            <span>{text('Personal')}</span>
            <button
              type="button"
              className={section === 'preferences' ? 'is-active' : ''}
              onClick={() => setSearchParams({ section: 'preferences' })}
              aria-current={section === 'preferences' ? 'page' : undefined}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.8 1.8 0 0 0 .36 2l-2.7 2.7a1.8 1.8 0 0 0-2-.35A1.8 1.8 0 0 0 14 21h-4a1.8 1.8 0 0 0-1.1-1.65 1.8 1.8 0 0 0-2 .35L4.2 17a1.8 1.8 0 0 0 .35-2A1.8 1.8 0 0 0 3 14v-4a1.8 1.8 0 0 0 1.55-1 1.8 1.8 0 0 0-.35-2l2.7-2.7a1.8 1.8 0 0 0 2 .35A1.8 1.8 0 0 0 10 3h4a1.8 1.8 0 0 0 1.1 1.65 1.8 1.8 0 0 0 2-.35L19.8 7a1.8 1.8 0 0 0-.35 2A1.8 1.8 0 0 0 21 10v4a1.8 1.8 0 0 0-1.6 1Z" />
              </svg>
              <span>
                <strong>{text('Preferences')}</strong>
                <small>{text('Appearance and region')}</small>
              </span>
            </button>
            {!demo && (
            <button
              type="button"
              className={section === 'security' ? 'is-active' : ''}
              onClick={() => setSearchParams({ section: 'security' })}
              aria-current={section === 'security' ? 'page' : undefined}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 3 4.5 6v5.5c0 4.7 3.2 8 7.5 9.5 4.3-1.5 7.5-4.8 7.5-9.5V6zM9 12l2 2 4-4" />
              </svg>
              <span>
                <strong>{text('Security')}</strong>
                <small>{text('Password and sessions')}</small>
              </span>
            </button>
            )}
          </div>
          {!demo && user?.role === 'admin' && (
            <div className="admin-settings-navigation-group">
              <span>{text('Administration')}</span>
              <button
                type="button"
                className={section === 'users' ? 'is-active' : ''}
                onClick={() => setSearchParams({ section: 'users' })}
                aria-current={section === 'users' ? 'page' : undefined}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M16 20v-1.5a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4V20M9.5 10.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM16 11l2 2 4-4" />
                </svg>
                <span>
                  <strong>{text('User accounts')}</strong>
                  <small>{text('Roles and access')}</small>
                </span>
              </button>
            </div>
          )}
          <p className="admin-settings-navigation-note">
            {text('More settings will appear here as the CMS grows.')}
          </p>
        </aside>

        <div className="admin-settings-content">
          <header className="admin-settings-content-header">
            <span className="settings-eyebrow">
              {section === 'users'
                ? text('Administration')
                : text('Personal')}
            </span>
            <h1>
              {section === 'users'
                ? text('User accounts')
                : section === 'security'
                  ? text('Security')
                  : text('Your preferences')}
            </h1>
            <p>
              {section === 'users'
              ? text('Manage who can access this CMS and what they are allowed to do.')
              : section === 'security'
                ? text('Protect your account and review where it is currently signed in.')
                : text('Adjust how the CMS interface looks and formats information for you.')}
            </p>
          </header>

          {section === 'users' && user?.role === 'admin' ? (
            <UserManagement />
          ) : section === 'security' ? (
            <SecuritySettings />
          ) : (
            <>
              <div className="settings-section">
                <div className="settings-section-header">
                  <h3>{text('Editor appearance')}</h3>
                  <p className="settings-section-description">
                    {text(
                      'This changes the CMS interface only. Your website theme is managed under Website settings.'
                    )}
                  </p>
                </div>
                <div
                  className="admin-choice-grid"
                  role="radiogroup"
                  aria-label={text('Editor appearance')}
                >
                  {(
                    [
                      ['system', 'Use system setting'],
                      ['light', 'Light'],
                      ['dark', 'Dark'],
                    ] as const
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      className={`admin-choice ${preferences.colorMode === value ? 'admin-choice--active' : ''}`}
                      onClick={() => updatePreferences({ colorMode: value })}
                      aria-pressed={preferences.colorMode === value}
                    >
                      <span
                        className={`admin-theme-preview admin-theme-preview--${value}`}
                        aria-hidden
                      />
                      <span>{text(label)}</span>
                      {value === 'system' && (
                        <small>
                          {text('Currently')}
                          {text(
                            resolvedColorMode === 'dark' ? 'Dark' : 'Light'
                          )}
                        </small>
                      )}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-section">
                <div className="settings-section-header">
                  <h3>{text('Language and region')}</h3>
                  <p className="settings-section-description">
                    {text(
                      'Choose how dates and regional information appear in the builder.'
                    )}
                  </p>
                </div>
                <div className="admin-settings-grid">
                  <label className="settings-field">
                    <span className="settings-field-label">
                      {text('Admin language')}
                    </span>
                    <NativeSelect
                      value={preferences.language}
                      onChange={(event) =>
                        updatePreferences({
                          language: event.target
                            .value as typeof preferences.language,
                        })
                      }
                    >
                      {LANGUAGES.map((language) => (
                        <option key={language.value} value={language.value}>
                          {language.label}
                        </option>
                      ))}
                    </NativeSelect>
                    <span className="settings-field-hint">
                      {text(
                        'Changing the language is applied immediately in the admin panel.'
                      )}
                    </span>
                  </label>

                  <label className="settings-field">
                    <span className="settings-field-label">
                      {text('Date format')}
                    </span>
                    <NativeSelect
                      value={preferences.dateFormat}
                      onChange={(event) =>
                        updatePreferences({
                          dateFormat: event.target
                            .value as typeof preferences.dateFormat,
                        })
                      }
                    >
                      {DATE_FORMATS.map((format) => (
                        <option key={format.value} value={format.value}>
                          {text(format.label)}
                        </option>
                      ))}
                    </NativeSelect>
                  </label>

                  <label className="settings-field">
                    <span className="settings-field-label">
                      {text('Timezone')}
                    </span>
                    <NativeSelect
                      value={preferences.timezone}
                      onChange={(event) =>
                        updatePreferences({ timezone: event.target.value })
                      }
                    >
                      {timezones.map((timezone) => (
                        <option key={timezone} value={timezone}>
                          {timezone}
                        </option>
                      ))}
                    </NativeSelect>
                  </label>
                </div>
                <p className="admin-storage-note">
                  {text(
                    'These preferences are currently saved in this browser.'
                  )}
                </p>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
