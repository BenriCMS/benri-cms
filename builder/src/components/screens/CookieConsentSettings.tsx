import { useI18n } from '../../i18n';
import {
  FormEvent,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { Link } from 'react-router-dom';
import {
  cookieConsentApi,
  type ConsentIntegration,
  type ConsentDiagnostics,
  type CookieConsentSettings as CookieSettings,
} from '../../api/client';
import './CookieConsentSettings.css';

type PreviewViewport = 'desktop' | 'mobile';
type PreviewTheme = 'light' | 'dark';
type PreviewPanel = 'banner' | 'preferences';

const contrastRatio = (foreground: string, background: string) => {
  const luminance = (hex: string) => {
    const channels = [1, 3, 5].map((offset) => {
      const value = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
      return value <= 0.03928
        ? value / 12.92
        : ((value + 0.055) / 1.055) ** 2.4;
    });
    return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  };
  const values = [luminance(foreground), luminance(background)].sort(
    (a, b) => b - a
  );
  return (values[0] + 0.05) / (values[1] + 0.05);
};

const field = (
  label: string,
  value: string | number,
  onChange: (value: string) => void,
  options?: { multiline?: boolean; type?: string; min?: number; max?: number }
) => (
  <label className="cookie-settings-field">
    <span>{label}</span>
    {options?.multiline ? (
      <textarea
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    ) : (
      <input
        type={options?.type || 'text'}
        min={options?.min}
        max={options?.max}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    )}
  </label>
);

export default function CookieConsentSettings() {
  const { text } = useI18n();
  const [settings, setSettings] = useState<CookieSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [integrations, setIntegrations] = useState<ConsentIntegration[]>([]);
  const [integrationRevision, setIntegrationRevision] = useState(0);
  const [diagnostics, setDiagnostics] = useState<ConsentDiagnostics | null>(
    null
  );
  const [previewViewport, setPreviewViewport] =
    useState<PreviewViewport>('desktop');
  const [previewTheme, setPreviewTheme] = useState<PreviewTheme>('light');
  const [previewPanel, setPreviewPanel] = useState<PreviewPanel>('banner');
  const savedState = useRef('');

  useEffect(() => {
    Promise.all([
      cookieConsentApi.getSettings(),
      cookieConsentApi.getIntegrations(),
      cookieConsentApi.getDiagnostics(),
    ])
      .then(([loadedSettings, loadedIntegrations, loadedDiagnostics]) => {
        setSettings(loadedSettings);
        setIntegrations(loadedIntegrations.items);
        setIntegrationRevision(loadedIntegrations.revision);
        setDiagnostics(loadedDiagnostics);
        savedState.current = JSON.stringify([
          loadedSettings,
          loadedIntegrations.items,
        ]);
      })
      .catch(() => setMessage('Could not load cookie settings.'));
  }, []);

  const dirty =
    settings !== null &&
    savedState.current !== '' &&
    savedState.current !== JSON.stringify([settings, integrations]);

  useEffect(() => {
    if (!dirty) return;
    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    const confirmLinkNavigation = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      const anchor = (event.target as Element | null)?.closest('a[href]');
      if (
        !anchor ||
        anchor.getAttribute('target') === '_blank' ||
        anchor.hasAttribute('download')
      )
        return;
      if (!window.confirm(text('Discard unsaved cookie consent changes?'))) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener('beforeunload', warnBeforeUnload);
    document.addEventListener('click', confirmLinkNavigation, true);
    return () => {
      window.removeEventListener('beforeunload', warnBeforeUnload);
      document.removeEventListener('click', confirmLinkNavigation, true);
    };
  }, [dirty]);

  const update = <K extends keyof CookieSettings>(
    key: K,
    value: CookieSettings[K]
  ) =>
    setSettings((current) =>
      current ? { ...current, [key]: value } : current
    );

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!settings) return;
    setSaving(true);
    setMessage('');
    try {
      const [savedSettings, savedIntegrations] = await Promise.all([
        cookieConsentApi.updateSettings(settings),
        cookieConsentApi.updateIntegrations(integrations, integrationRevision),
      ]);
      setSettings(savedSettings);
      setIntegrations(savedIntegrations.items);
      setIntegrationRevision(savedIntegrations.revision);
      savedState.current = JSON.stringify([
        savedSettings,
        savedIntegrations.items,
      ]);
      setMessage('Cookie settings saved.');
    } catch (error) {
      if (
        (error as { response?: { status?: number } }).response?.status === 409
      ) {
        setMessage(
          'These settings or integrations changed in another session. Reload the page before saving again.'
        );
      } else {
        setMessage(
          'Could not save cookie settings. Check the fields and try again.'
        );
      }
    } finally {
      setSaving(false);
    }
  };

  const reset = async () => {
    if (!settings) return;
    if (
      !window.confirm(
        text('Reset all cookie banner settings to their defaults?')
      )
    )
      return;
    try {
      const resetSettings = await cookieConsentApi.resetSettings(
        settings.revision
      );
      setSettings(resetSettings);
      savedState.current = JSON.stringify([resetSettings, integrations]);
      setMessage('Cookie settings reset to defaults.');
    } catch (error) {
      if (
        (error as { response?: { status?: number } }).response?.status === 409
      ) {
        setMessage(
          'These settings changed in another session. Reload before resetting.'
        );
      } else {
        setMessage('Could not reset cookie settings.');
      }
    }
  };

  const reprompt = () => {
    if (!settings) return;
    if (
      !window.confirm(
        text(
          'Increase the consent version and ask every visitor for consent again after saving?'
        )
      )
    )
      return;
    update('consent_version', settings.consent_version + 1);
    setMessage(
      'Consent version increased. Save changes to ask visitors again.'
    );
  };

  const updateIntegration = (
    index: number,
    changes: Partial<ConsentIntegration>
  ) =>
    setIntegrations((current) =>
      current.map((item, itemIndex) =>
        itemIndex === index ? { ...item, ...changes } : item
      )
    );

  const addIntegration = () =>
    setIntegrations((current) => [
      ...current,
      {
        id: `integration-${current.length + 1}`,
        label: 'New integration',
        category: 'analytics',
        placement: 'body_end',
        src: 'https://example.com/script.js',
        enabled: true,
      },
    ]);

  const addGoogleAnalytics = () => {
    if (
      integrations.some(
        (integration) => integration.provider === 'google_analytics'
      )
    ) {
      setMessage('A Google Analytics 4 integration already exists.');
      return;
    }
    setIntegrations((current) => [
      ...current,
      {
        id: 'google-analytics-4',
        label: 'Google Analytics 4',
        provider: 'google_analytics',
        measurement_id: '',
        category: 'analytics',
        placement: 'head',
        enabled: true,
      },
    ]);
    setMessage('Enter the GA4 Measurement ID, then save changes.');
  };

  if (!settings) {
    return (
      <div className="cookie-settings-loading">
        {text(message || 'Loading…')}
      </div>
    );
  }

  const previewBackground = settings.inherit_theme
    ? previewTheme === 'dark'
      ? '#111827'
      : '#ffffff'
    : settings.background_color;
  const previewText = settings.inherit_theme
    ? previewTheme === 'dark'
      ? '#f8fafc'
      : '#0f172a'
    : settings.text_color;
  const previewPrimary = settings.inherit_theme
    ? previewTheme === 'dark'
      ? '#60a5fa'
      : '#2563eb'
    : settings.primary_color;
  const previewMuted = settings.inherit_theme
    ? previewTheme === 'dark'
      ? '#94a3b8'
      : '#475569'
    : settings.muted_color;
  const previewBorder = settings.inherit_theme
    ? previewTheme === 'dark'
      ? '#334155'
      : '#cbd5e1'
    : settings.border_color;
  const previewSecondary = settings.inherit_theme
    ? previewTheme === 'dark'
      ? '#1e293b'
      : '#f1f5f9'
    : settings.secondary_color;
  const textContrast = contrastRatio(previewText, previewBackground);
  const buttonContrast = contrastRatio('#ffffff', previewPrimary);
  const previewButtons =
    settings.button_order === 'reject-first'
      ? [
          <button key="reject">{settings.reject_label}</button>,
          <button key="accept" className="cookie-preview-primary">
            {settings.accept_label}
          </button>,
        ]
      : [
          <button key="accept" className="cookie-preview-primary">
            {settings.accept_label}
          </button>,
          <button key="reject">{settings.reject_label}</button>,
        ];

  return (
    <div className="cookie-settings-page">
      <header className="cookie-settings-header">
        <div>
          <Link to="/plugins">{text('← Plugins')}</Link>
          <h1>{text('Cookie Consent')}</h1>
          <p>
            {text(
              'Customize the site-wide banner, choices, and consent lifetime.'
            )}
          </p>
        </div>
        <button
          type="submit"
          form="cookie-settings-form"
          className="ui-button ui-button--primary"
          disabled={saving}
        >
          {saving ? text('Saving…') : text('Save changes')}
        </button>
      </header>

      {message && (
        <div className="cookie-settings-message" role="status">
          {text(message)}
        </div>
      )}
      {dirty && (
        <div className="cookie-settings-unsaved" role="status">
          {text('Unsaved changes')}
        </div>
      )}

      <div className="cookie-settings-layout">
        <form id="cookie-settings-form" onSubmit={save}>
          <section className="cookie-settings-card">
            <h2>{text('Content')}</h2>
            {field(text('Title'), settings.title, (value) =>
              update('title', value)
            )}
            {field(
              text('Description'),
              settings.description,
              (value) => update('description', value),
              { multiline: true }
            )}
            <div className="cookie-settings-grid">
              {field(text('Accept button'), settings.accept_label, (value) =>
                update('accept_label', value)
              )}
              {field(text('Reject button'), settings.reject_label, (value) =>
                update('reject_label', value)
              )}
              {field(
                text('Preferences button'),
                settings.manage_label,
                (value) => update('manage_label', value)
              )}
              {field(text('Save button'), settings.save_label, (value) =>
                update('save_label', value)
              )}
              {field(
                text('Close button label'),
                settings.close_label,
                (value) => update('close_label', value)
              )}
              {field(
                text('Reopen link label'),
                settings.reopen_label,
                (value) => update('reopen_label', value)
              )}
              {field(
                text('Preferences title'),
                settings.preferences_title,
                (value) => update('preferences_title', value)
              )}
              {field(
                text('Preferences introduction'),
                settings.preferences_intro,
                (value) => update('preferences_intro', value),
                { multiline: true }
              )}
              {field(
                text('Policy link label'),
                settings.policy_label,
                (value) => update('policy_label', value)
              )}
              {field(text('Policy URL'), settings.policy_url, (value) =>
                update('policy_url', value)
              )}
            </div>
          </section>

          <section className="cookie-settings-card">
            <h2>{text('Cookie categories')}</h2>
            <p className="cookie-settings-help">
              {text('Necessary cookies are always enabled.')}
            </p>
            <div className="cookie-settings-grid">
              {field(
                text('Necessary label'),
                settings.necessary_label,
                (value) => update('necessary_label', value)
              )}
              {field(
                text('Necessary description'),
                settings.necessary_description,
                (value) => update('necessary_description', value),
                { multiline: true }
              )}
              {field(
                text('Analytics label'),
                settings.analytics_label,
                (value) => update('analytics_label', value)
              )}
              {field(
                text('Analytics description'),
                settings.analytics_description,
                (value) => update('analytics_description', value),
                { multiline: true }
              )}
              {field(
                text('Marketing label'),
                settings.marketing_label,
                (value) => update('marketing_label', value)
              )}
              {field(
                text('Marketing description'),
                settings.marketing_description,
                (value) => update('marketing_description', value),
                { multiline: true }
              )}
              {field(
                text('Preferences label'),
                settings.preferences_label,
                (value) => update('preferences_label', value)
              )}
              {field(
                text('Preferences description'),
                settings.preferences_description,
                (value) => update('preferences_description', value),
                { multiline: true }
              )}
            </div>
            {(['analytics', 'marketing', 'preferences'] as const).map(
              (category) => {
                const key = `${category}_enabled` as const;
                return (
                  <label className="cookie-settings-toggle" key={category}>
                    <span>
                      <strong>
                        {category[0].toUpperCase() + category.slice(1)}
                      </strong>
                      <small>
                        {text(
                          'Allow visitors to grant or reject this category.'
                        )}
                      </small>
                    </span>
                    <input
                      type="checkbox"
                      checked={settings[key]}
                      onChange={(event) => {
                        update(key, event.target.checked);
                        setMessage(
                          'Category availability changed. Increase the consent version before saving if this changes what visitors are consenting to.'
                        );
                      }}
                    />
                  </label>
                );
              }
            )}
          </section>

          <section className="cookie-settings-card">
            <h2>{text('Appearance and behavior')}</h2>
            <div className="cookie-settings-grid">
              <label className="cookie-settings-field">
                <span>{text('Position')}</span>
                <select
                  value={settings.position}
                  onChange={(event) =>
                    update(
                      'position',
                      event.target.value as CookieSettings['position']
                    )
                  }
                >
                  <option value="bottom">{text('Bottom bar')}</option>
                  <option value="top">{text('Top bar')}</option>
                  <option value="bottom-left">{text('Bottom left box')}</option>
                  <option value="bottom-right">
                    {text('Bottom right box')}
                  </option>
                  <option value="center">{text('Center with backdrop')}</option>
                </select>
              </label>
              {field(
                text('Corner radius'),
                settings.border_radius,
                (value) => update('border_radius', Number(value)),
                { type: 'number', min: 0, max: 32 }
              )}
              {field(
                text('Primary color'),
                settings.primary_color,
                (value) => update('primary_color', value),
                { type: 'color' }
              )}
              {field(
                text('Background'),
                settings.background_color,
                (value) => update('background_color', value),
                { type: 'color' }
              )}
              {field(
                text('Text color'),
                settings.text_color,
                (value) => update('text_color', value),
                { type: 'color' }
              )}
              {field(
                text('Muted text color'),
                settings.muted_color,
                (value) => update('muted_color', value),
                { type: 'color' }
              )}
              {field(
                text('Border color'),
                settings.border_color,
                (value) => update('border_color', value),
                { type: 'color' }
              )}
              {field(
                text('Secondary button color'),
                settings.secondary_color,
                (value) => update('secondary_color', value),
                { type: 'color' }
              )}
              {field(
                text('Consent expires after days'),
                settings.expiry_days,
                (value) => update('expiry_days', Number(value)),
                { type: 'number', min: 1, max: 730 }
              )}
              {field(
                text('Consent version'),
                settings.consent_version,
                (value) => update('consent_version', Number(value)),
                { type: 'number', min: 1 }
              )}
              {field(
                text('Consent cookie name'),
                settings.cookie_name,
                (value) => update('cookie_name', value)
              )}
              <label className="cookie-settings-field">
                <span>{text('SameSite policy')}</span>
                <select
                  value={settings.same_site}
                  onChange={(event) =>
                    update(
                      'same_site',
                      event.target.value as CookieSettings['same_site']
                    )
                  }
                >
                  <option value="Lax">{text('Lax')}</option>
                  <option value="Strict">{text('Strict')}</option>
                  <option value="None">{text('None')}</option>
                </select>
              </label>
              <label className="cookie-settings-field">
                <span>{text('Secure cookie policy')}</span>
                <select
                  value={settings.secure_policy}
                  onChange={(event) =>
                    update(
                      'secure_policy',
                      event.target.value as CookieSettings['secure_policy']
                    )
                  }
                >
                  <option value="auto">{text('Automatic (HTTPS)')}</option>
                  <option value="always">{text('Always secure')}</option>
                  <option value="never">{text('Never secure')}</option>
                </select>
              </label>
              {field(
                text('Cookie domain (optional)'),
                settings.cookie_domain,
                (value) => update('cookie_domain', value)
              )}
              {field(
                text('Backdrop color'),
                settings.overlay_color,
                (value) => update('overlay_color', value),
                { type: 'color' }
              )}
              {field(
                text('Backdrop opacity (%)'),
                settings.overlay_opacity,
                (value) => update('overlay_opacity', Number(value)),
                { type: 'number', min: 0, max: 90 }
              )}
              {field(
                text('Maximum width (px)'),
                settings.max_width,
                (value) => update('max_width', Number(value)),
                { type: 'number', min: 280, max: 1000 }
              )}
              {field(
                text('Content padding (px)'),
                settings.content_padding,
                (value) => update('content_padding', Number(value)),
                { type: 'number', min: 8, max: 48 }
              )}
              {field(
                text('Font size (px)'),
                settings.font_size,
                (value) => update('font_size', Number(value)),
                { type: 'number', min: 12, max: 24 }
              )}
              {field(
                text('Title size (px)'),
                settings.title_size,
                (value) => update('title_size', Number(value)),
                { type: 'number', min: 14, max: 36 }
              )}
              {field(
                text('Shadow strength (%)'),
                settings.shadow_strength,
                (value) => update('shadow_strength', Number(value)),
                { type: 'number', min: 0, max: 100 }
              )}
              {field(
                text('Layer (z-index)'),
                settings.z_index,
                (value) => update('z_index', Number(value)),
                { type: 'number', min: 1000, max: 2147483000 }
              )}
              <label className="cookie-settings-field">
                <span>{text('Button order')}</span>
                <select
                  value={settings.button_order}
                  onChange={(event) =>
                    update(
                      'button_order',
                      event.target.value as CookieSettings['button_order']
                    )
                  }
                >
                  <option value="accept-first">{text('Accept first')}</option>
                  <option value="reject-first">{text('Reject first')}</option>
                </select>
              </label>
              {field(
                text('Custom CSS classes'),
                settings.custom_class,
                (value) => update('custom_class', value)
              )}
              <label className="cookie-settings-field">
                <span>{text('Unclassified script policy')}</span>
                <select
                  value={settings.unclassified_script_policy}
                  onChange={(event) =>
                    update(
                      'unclassified_script_policy',
                      event.target
                        .value as CookieSettings['unclassified_script_policy']
                    )
                  }
                >
                  <option value="warn">{text('Warn only')}</option>
                  <option value="block">
                    {text('Block unclassified scripts')}
                  </option>
                </select>
              </label>
            </div>
            {settings.unclassified_script_policy === 'block' && (
              <div className="cookie-settings-warning" role="status">
                <strong>{text('Strict script blocking enabled')}</strong>
                <p>
                  {text(
                    'Executable scripts without a consent category will be removed. Test navigation and interactive blocks before publishing.'
                  )}
                </p>
              </div>
            )}
            <label className="cookie-settings-toggle">
              <span>
                <strong>{text('Inherit site theme')}</strong>
                <small>
                  {text(
                    'Use the active site theme colors and adapt to light or dark mode.'
                  )}
                </small>
              </span>
              <input
                type="checkbox"
                checked={settings.inherit_theme}
                onChange={(event) =>
                  update('inherit_theme', event.target.checked)
                }
              />
            </label>
            <label className="cookie-settings-toggle">
              <span>
                <strong>{text('Full-width mobile buttons')}</strong>
                <small>
                  {text(
                    'Stack actions and expand them to the popup width on small screens.'
                  )}
                </small>
              </span>
              <input
                type="checkbox"
                checked={settings.full_width_mobile}
                onChange={(event) =>
                  update('full_width_mobile', event.target.checked)
                }
              />
            </label>
            <label className="cookie-settings-toggle">
              <span>
                <strong>{text('Respect Global Privacy Control')}</strong>
                <small>
                  {text(
                    'Automatically reject optional categories when the browser sends a GPC signal.'
                  )}
                </small>
              </span>
              <input
                type="checkbox"
                checked={settings.respect_gpc}
                onChange={(event) =>
                  update('respect_gpc', event.target.checked)
                }
              />
            </label>
            <label className="cookie-settings-toggle">
              <span>
                <strong>{text('Respect Do Not Track')}</strong>
                <small>
                  {text(
                    'Automatically reject optional categories when the browser sends a DNT signal.'
                  )}
                </small>
              </span>
              <input
                type="checkbox"
                checked={settings.respect_dnt}
                onChange={(event) =>
                  update('respect_dnt', event.target.checked)
                }
              />
            </label>
            <label className="cookie-settings-toggle">
              <span>
                <strong>{text('Allow closing preferences')}</strong>
                <small>
                  {text(
                    'Show the close button and allow backdrop clicks without changing consent.'
                  )}
                </small>
              </span>
              <input
                type="checkbox"
                checked={settings.allow_close}
                onChange={(event) =>
                  update('allow_close', event.target.checked)
                }
              />
            </label>
            <p className="cookie-settings-help">
              {text(
                'Increase the consent version when categories or purposes materially change. Visitors will be asked again.'
              )}
            </p>
            <div className="cookie-settings-secondary-actions">
              <button type="button" className="ui-button" onClick={reprompt}>
                {text('Reprompt visitors')}
              </button>
              <button type="button" className="ui-button" onClick={reset}>
                {text('Reset defaults')}
              </button>
            </div>
          </section>

          <section className="cookie-settings-card">
            <div className="cookie-settings-section-header">
              <div>
                <h2>{text('Consent-aware integrations')}</h2>
                <p className="cookie-settings-help">
                  {text(
                    'External scripts remain inert until their category is granted. Google Analytics uses Consent Mode v2.'
                  )}
                </p>
              </div>
              <div className="cookie-settings-secondary-actions">
                <button
                  type="button"
                  className="ui-button ui-button--sm"
                  onClick={addGoogleAnalytics}
                >
                  {text('Add Google Analytics 4')}
                </button>
                <button
                  type="button"
                  className="ui-button ui-button--sm"
                  onClick={addIntegration}
                >
                  {text('Add custom script')}
                </button>
              </div>
            </div>
            {integrations.length === 0 && (
              <p className="cookie-settings-help">
                {text('No managed integrations yet.')}
              </p>
            )}
            {integrations.map((integration, index) => (
              <div
                className="cookie-integration"
                key={`${integration.id}-${index}`}
              >
                {integration.provider === 'google_analytics' && (
                  <div className="cookie-settings-help">
                    {text(
                      'Consent defaults to denied before GA loads. Analytics storage is granted only after analytics consent; advertising signals follow marketing consent.'
                    )}
                  </div>
                )}
                <div className="cookie-settings-grid">
                  {field(text('Identifier'), integration.id, (value) =>
                    updateIntegration(index, { id: value })
                  )}
                  {field(text('Label'), integration.label, (value) =>
                    updateIntegration(index, { label: value })
                  )}
                  {integration.provider === 'google_analytics' ? (
                    <>
                      {field(
                        'GA4 Measurement ID',
                        integration.measurement_id || '',
                        (value) =>
                          updateIntegration(index, {
                            measurement_id: value.trim().toUpperCase(),
                          })
                      )}
                      <label className="cookie-settings-field">
                        <span>{text('Category')}</span>
                        <input value="Analytics" disabled />
                      </label>
                      <label className="cookie-settings-field">
                        <span>{text('Placement')}</span>
                        <input value="Document head" disabled />
                      </label>
                    </>
                  ) : (
                    <>
                      <label className="cookie-settings-field">
                        <span>{text('Category')}</span>
                        <select
                          value={integration.category}
                          onChange={(event) =>
                            updateIntegration(index, {
                              category: event.target
                                .value as ConsentIntegration['category'],
                            })
                          }
                        >
                          <option value="necessary">{text('Necessary')}</option>
                          <option value="analytics">{text('Analytics')}</option>
                          <option value="marketing">{text('Marketing')}</option>
                          <option value="preferences">
                            {text('Preferences')}
                          </option>
                        </select>
                      </label>
                      <label className="cookie-settings-field">
                        <span>{text('Placement')}</span>
                        <select
                          value={integration.placement || 'body_end'}
                          onChange={(event) =>
                            updateIntegration(index, {
                              placement: event.target
                                .value as ConsentIntegration['placement'],
                            })
                          }
                        >
                          <option value="head">{text('Document head')}</option>
                          <option value="body_end">
                            {text('End of body')}
                          </option>
                        </select>
                      </label>
                      {field(
                        text('Script URL'),
                        integration.src || '',
                        (value) => updateIntegration(index, { src: value })
                      )}
                      {field(
                        text('Cleanup function (optional)'),
                        integration.cleanup_global || '',
                        (value) =>
                          updateIntegration(index, {
                            cleanup_global: value || undefined,
                          })
                      )}
                    </>
                  )}
                </div>
                <div className="cookie-integration-actions">
                  <label>
                    <input
                      type="checkbox"
                      checked={integration.enabled}
                      onChange={(event) =>
                        updateIntegration(index, {
                          enabled: event.target.checked,
                        })
                      }
                    />{' '}
                    {text('Enabled')}
                  </label>
                  <button
                    type="button"
                    className="plugin-uninstall-button"
                    onClick={() =>
                      setIntegrations((current) =>
                        current.filter((_, itemIndex) => itemIndex !== index)
                      )
                    }
                  >
                    {text('Remove')}
                  </button>
                </div>
              </div>
            ))}
            {diagnostics && diagnostics.review_required.length > 0 && (
              <div className="cookie-settings-warning" role="status">
                <strong>{text('JavaScript review required')}</strong>
                <p>{diagnostics.message}</p>
                <p>
                  {diagnostics.review_required
                    .map((plugin) => plugin.name)
                    .join(', ')}
                </p>
              </div>
            )}
          </section>
        </form>

        <aside className="cookie-preview-card">
          <div className="cookie-preview-header">
            <span className="cookie-preview-label">{text('Live preview')}</span>
            <div
              className="cookie-preview-toolbar"
              aria-label={text('Preview options')}
            >
              <button
                type="button"
                className={previewPanel === 'banner' ? 'is-active' : ''}
                onClick={() => setPreviewPanel('banner')}
              >
                {text('Banner')}
              </button>
              <button
                type="button"
                className={previewPanel === 'preferences' ? 'is-active' : ''}
                onClick={() => setPreviewPanel('preferences')}
              >
                {text('Preferences')}
              </button>
              <button
                type="button"
                className={previewViewport === 'desktop' ? 'is-active' : ''}
                onClick={() => setPreviewViewport('desktop')}
              >
                {text('Desktop')}
              </button>
              <button
                type="button"
                className={previewViewport === 'mobile' ? 'is-active' : ''}
                onClick={() => setPreviewViewport('mobile')}
              >
                {text('Mobile')}
              </button>
              <button
                type="button"
                className={previewTheme === 'light' ? 'is-active' : ''}
                onClick={() => setPreviewTheme('light')}
              >
                {text('Light')}
              </button>
              <button
                type="button"
                className={previewTheme === 'dark' ? 'is-active' : ''}
                onClick={() => setPreviewTheme('dark')}
              >
                {text('Dark')}
              </button>
            </div>
          </div>
          <div
            className={`cookie-preview-stage cookie-preview-stage--${previewViewport} cookie-preview-stage--${previewTheme}`}
          >
            <div
              className={`cookie-preview cookie-preview--${settings.position} ${previewPanel === 'preferences' ? 'cookie-preview--preferences' : ''} ${settings.full_width_mobile ? 'cookie-preview--mobile-full' : ''}`}
              style={
                {
                  '--preview-primary': previewPrimary,
                  '--preview-bg': previewBackground,
                  '--preview-text': previewText,
                  '--preview-muted': previewMuted,
                  '--preview-border': previewBorder,
                  '--preview-secondary': previewSecondary,
                  '--preview-overlay': settings.overlay_color,
                  '--preview-overlay-opacity': `${settings.overlay_opacity}%`,
                  '--preview-radius': `${settings.border_radius}px`,
                  '--preview-width': `${settings.max_width}px`,
                  '--preview-padding': `${settings.content_padding}px`,
                  '--preview-font-size': `${settings.font_size}px`,
                  '--preview-title-size': `${settings.title_size}px`,
                  '--preview-shadow-strength': `${settings.shadow_strength}%`,
                } as CSSProperties
              }
            >
              {previewPanel === 'banner' ? (
                <>
                  <h2>{settings.title}</h2>
                  <p>{settings.description}</p>
                  <a>{settings.policy_label}</a>
                  <div>
                    {previewButtons}
                    <button
                      type="button"
                      onClick={() => setPreviewPanel('preferences')}
                    >
                      {settings.manage_label}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="cookie-preview-dialog-head">
                    <h2>{settings.preferences_title}</h2>
                    {settings.allow_close && (
                      <button
                        type="button"
                        aria-label={settings.close_label}
                        onClick={() => setPreviewPanel('banner')}
                      >
                        ×
                      </button>
                    )}
                  </div>
                  <p>{settings.preferences_intro}</p>
                  <div className="cookie-preview-categories">
                    {[
                      [
                        settings.necessary_label,
                        settings.necessary_description,
                        true,
                        true,
                      ],
                      [
                        settings.analytics_label,
                        settings.analytics_description,
                        settings.analytics_enabled,
                        false,
                      ],
                      [
                        settings.marketing_label,
                        settings.marketing_description,
                        settings.marketing_enabled,
                        false,
                      ],
                      [
                        settings.preferences_label,
                        settings.preferences_description,
                        settings.preferences_enabled,
                        false,
                      ],
                    ]
                      .filter((category) => category[2])
                      .map(([label, description, , locked]) => (
                        <label key={String(label)}>
                          <span>
                            <strong>{label}</strong>
                            <small>{description}</small>
                          </span>
                          <input
                            type="checkbox"
                            defaultChecked={Boolean(locked)}
                            disabled={Boolean(locked)}
                          />
                        </label>
                      ))}
                  </div>
                  <div>
                    <button className="cookie-preview-primary">
                      {settings.save_label}
                    </button>
                    {previewButtons}
                  </div>
                </>
              )}
            </div>
          </div>
          {(textContrast < 4.5 || buttonContrast < 4.5) && (
            <div className="cookie-preview-warning" role="status">
              {text('Low color contrast:')}
              {textContrast < 4.5 ? `text ${textContrast.toFixed(1)}:1` : ''}
              {textContrast < 4.5 && buttonContrast < 4.5 ? ', ' : ''}
              {buttonContrast < 4.5
                ? `primary button ${buttonContrast.toFixed(1)}:1`
                : ''}
              {text('. Aim for at least 4.5:1.')}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
