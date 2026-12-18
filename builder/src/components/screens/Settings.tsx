import { ActionButton, Input, NativeSelect } from '../ui/primitives';
import { themePreviewLabels } from '../../utils/themePreviewLabels';
import { useI18n } from '../../i18n';
import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  SiteFontFamily,
  SiteDateDisplay,
  Theme,
  ThemeColors,
  ThemeConfig,
  ThemeListResponse,
  themesApi,
  type SiteIdentity,
} from '../../api/client';
import { DemoModeContext } from '../../contexts/DemoModeContext';
import { useTheme } from '../../contexts/ThemeContext';
import {
  installFontCatalogLink,
  SITE_FONT_CHOICES,
} from '../../utils/fontCatalog';
import ColorPicker from '../ui/ColorPicker';
import AdvancedToggle from '../editor/pageEditor/AdvancedToggle';
import SettingsTabs from './SettingsTabs';
import NotFoundPageSettings from './NotFoundPageSettings';
import WebsiteIdentitySettings from './WebsiteIdentitySettings';
import './Settings.css';

const COLOR_FIELDS: { key: keyof ThemeColors; label: string }[] = [
  { key: 'primary', label: 'Primary' },
  { key: 'secondary', label: 'Secondary' },
  { key: 'accent', label: 'Accent' },
  { key: 'background', label: 'Page background' },
  { key: 'surface', label: 'Cards and panels' },
  { key: 'text', label: 'Main text' },
  { key: 'text_muted', label: 'Muted text' },
  { key: 'border', label: 'Borders' },
];

const DATE_FORMAT_OPTIONS: {
  value: SiteDateDisplay['format'];
  label: string;
  example: string;
}[] = [
  { value: 'day-month-year', label: 'Day Month Year', example: '24 June 2026' },
  {
    value: 'month-day-year',
    label: 'Month Day, Year',
    example: 'June 24, 2026',
  },
  { value: 'year-month-day', label: 'Year-Month-Day', example: '2026-06-24' },
];

interface SettingsProps {
  embedded?: boolean;
  onIdentityChange?: (identity: SiteIdentity) => void;
}

export default function Settings({
  embedded = false,
  onIdentityChange,
}: SettingsProps) {
  const { text } = useI18n();
  const isDemo = useContext(DemoModeContext);
  const [themes, setThemes] = useState<Theme[]>([]);
  const [activeThemeId, setActiveThemeId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [activating, setActivating] = useState<string | null>(null);
  const [themeConfig, setThemeConfig] = useState<ThemeConfig | null>(null);
  const [appearanceLoading, setAppearanceLoading] = useState(true);
  const [colorDraft, setColorDraft] = useState<Partial<ThemeColors>>({});
  const [fontDraft, setFontDraft] = useState<SiteFontFamily | null>(null);
  const [dateDisplayDraft, setDateDisplayDraft] = useState<SiteDateDisplay>({
    format: 'day-month-year',
    show_time: false,
  });
  const [customFontSource, setCustomFontSource] = useState<'google' | 'upload'>(
    'google'
  );
  const [customFontFamily, setCustomFontFamily] = useState('');
  const [customFontFile, setCustomFontFile] = useState<File | null>(null);
  const [fontDropdownOpen, setFontDropdownOpen] = useState(false);
  const [showAdvancedSettings, setShowAdvancedSettings] = useState(false);
  const [fontSaving, setFontSaving] = useState(false);
  const [dateSaving, setDateSaving] = useState(false);
  const [appearanceError, setAppearanceError] = useState<string | null>(null);
  const themeSelectionRef = useRef(0);
  const configRequestRef = useRef(0);
  const colorSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { refreshTheme, demoAppearance, setDemoAppearance } = useTheme();
  const demoAppearanceRef = useRef(demoAppearance);
  demoAppearanceRef.current = demoAppearance;

  const loadThemeConfig = useCallback(async () => {
    const request = ++configRequestRef.current;
    try {
      setAppearanceLoading(true);
      const loaded = isDemo && demoAppearanceRef.current ? demoAppearanceRef.current.config : await themesApi.getActiveConfig();
      if (request !== configRequestRef.current) return;
      const config = isDemo && demoAppearanceRef.current ? demoAppearanceRef.current.config : loaded;
      setThemeConfig(config);
      setColorDraft(config.colors);
      setFontDraft(config.site_font ?? null);
      setDateDisplayDraft(
        config.date_display ?? { format: 'day-month-year', show_time: false }
      );
      setCustomFontSource(config.custom_font?.source ?? 'google');
      setCustomFontFamily(config.custom_font?.family ?? '');
      setCustomFontFile(null);
      setAppearanceError(null);
    } catch (error) {
      if (request !== configRequestRef.current) return;
      console.error('Failed to load site appearance:', error);
      setAppearanceError('Could not load site appearance settings');
    } finally {
      if (request === configRequestRef.current) setAppearanceLoading(false);
    }
  }, [isDemo, demoAppearance]);

  const loadThemes = useCallback(async () => {
    try {
      const data: ThemeListResponse = await themesApi.list();
      setThemes(data.themes);
      setActiveThemeId(isDemo && demoAppearanceRef.current ? demoAppearanceRef.current.config.id : data.active_theme_id);
    } catch (error) {
      console.error('Failed to load themes:', error);
    } finally {
      setLoading(false);
    }
  }, [isDemo]);

  useEffect(() => {
    loadThemes();
  }, [loadThemes]);

  useEffect(() => {
    loadThemeConfig();
    return () => { configRequestRef.current += 1; };
  }, [activeThemeId, loadThemeConfig]);

  useEffect(() => {
    installFontCatalogLink();
  }, []);

  useEffect(
    () => () => {
      themeSelectionRef.current += 1;
      if (colorSaveTimerRef.current) {
        clearTimeout(colorSaveTimerRef.current);
      }
    },
    []
  );

  const handleActivateTheme = async (themeId: string) => {
    const selection = ++themeSelectionRef.current;
    if (themeId === activeThemeId) {
      if (isDemo) setActivating(null);
      return;
    }
    try {
      setActivating(themeId);
      if (isDemo) {
        const theme = themes.find(item => item.id === themeId);
        if (!theme) return;
        const css = await themesApi.getCss(themeId);
        if (selection !== themeSelectionRef.current) return;
        const latestConfig = demoAppearanceRef.current?.config ?? themeConfig;
        setDemoAppearance({ ...latestConfig, ...theme, theme_source_colors: theme.colors, overrides: null }, css, latestConfig?.colors);
        setActiveThemeId(themeId);
        return;
      }
      await themesApi.activate(themeId);
      setActiveThemeId(themeId);
      await refreshTheme();
      await loadThemeConfig();
    } catch (error) {
      if (isDemo && selection !== themeSelectionRef.current) return;
      console.error('Failed to activate theme:', error);
      alert(text('Failed to activate theme'));
    } finally {
      if (!isDemo || selection === themeSelectionRef.current) setActivating(null);
    }
  };

  const handleColorChange = (key: keyof ThemeColors, value: string) => {
    if (isDemo) {
      if (!themeConfig) return;
      themeSelectionRef.current += 1;
      setActivating(null);
      const colors = { ...colorDraft, [key]: value };
      setColorDraft(colors);
      setDemoAppearance({ ...themeConfig, colors }, undefined, themeConfig.colors);
      return;
    }
    setColorDraft((draft) => {
      const nextDraft = { ...draft, [key]: value };

      if (colorSaveTimerRef.current) {
        clearTimeout(colorSaveTimerRef.current);
      }
      colorSaveTimerRef.current = setTimeout(async () => {
        try {
          setAppearanceError(null);
          await themesApi.putThemeColors(nextDraft);
          await refreshTheme();
        } catch (error) {
          console.error(error);
          setAppearanceError('Failed to save site colors');
        }
      }, 300);

      return nextDraft;
    });
  };

  const handleSelectFont = async (font: SiteFontFamily) => {
    if (isDemo) {
      if (!themeConfig) return;
      setFontDraft(font);
      setFontDropdownOpen(false);
      setDemoAppearance({ ...themeConfig, site_font: font }, undefined, themeConfig.colors);
      return;
    }
    setFontDraft(font);
    setFontDropdownOpen(false);
    try {
      setFontSaving(true);
      setAppearanceError(null);
      await themesApi.putThemeSiteFont(font);
      await refreshTheme();
    } catch (error) {
      console.error(error);
      setAppearanceError('Failed to save site font');
    } finally {
      setFontSaving(false);
    }
  };

  const handleSaveCustomFont = async () => {
    const family = customFontFamily.trim();
    if (!family) {
      setAppearanceError('Enter the font family name');
      return;
    }
    if (customFontSource === 'upload' && !customFontFile) {
      setAppearanceError('Choose a font file to upload');
      return;
    }
    try {
      setFontSaving(true);
      setAppearanceError(null);
      if (customFontSource === 'google') {
        await themesApi.putGoogleFont(family);
      } else if (customFontFile) {
        await themesApi.uploadCustomFont(customFontFile, family);
      }
      await refreshTheme();
      await loadThemeConfig();
    } catch (error) {
      console.error(error);
      setAppearanceError('Failed to save the custom font');
    } finally {
      setFontSaving(false);
    }
  };

  const handleSaveDateDisplay = async () => {
    try {
      setDateSaving(true);
      setAppearanceError(null);
      await themesApi.putSiteDateDisplay(dateDisplayDraft);
      await loadThemeConfig();
    } catch (error) {
      console.error(error);
      setAppearanceError('Failed to save date display settings');
    } finally {
      setDateSaving(false);
    }
  };

  if (loading) {
    return <div className="settings-loading">{text('Loading...')}</div>;
  }

  const sourceColors = themeConfig?.theme_source_colors ?? {};
  const selectedSiteFont = SITE_FONT_CHOICES.find(
    (font) => font.id === fontDraft
  );

  return (
    <div className={`settings ${embedded ? 'settings--embedded' : ''}`}>
      {!embedded && (
        <>
          <div className="settings-header">
            <span className="settings-eyebrow">{text('Configuration')}</span>
            <h2>{text('Settings')}</h2>
            <p>
              {text(
                'Website-wide choices and personal editor preferences live separately.'
              )}
            </p>
          </div>
          <SettingsTabs />
        </>
      )}

      {!isDemo && <WebsiteIdentitySettings onSaved={onIdentityChange} />}
      {!isDemo && <NotFoundPageSettings />}

      {!isDemo && <AdvancedToggle
        isSelected={showAdvancedSettings}
        onChange={setShowAdvancedSettings}
        controls="site-appearance-settings-panel"
      />}

      <div id="site-appearance-settings-panel">
        <>
          <div className="settings-section" hidden={showAdvancedSettings}>
            <div className="settings-section-header">
              <h3>{text('Theme')}</h3>
              <p className="settings-section-description">
                {text('Choose the starting look for your website.')}
              </p>
            </div>

            <div className="theme-grid">
              {themes.map((theme) => (
                <div
                  key={theme.id}
                  className={`theme-card ${activeThemeId === theme.id ? 'theme-card--active' : ''}`}
                  onClick={() => handleActivateTheme(theme.id)}
                >
                  <div className="theme-card-preview">
                    <div
                      className="theme-card-colors"
                      style={
                        {
                          '--preview-primary':
                            theme.colors.primary ?? '#0a74da',
                          '--preview-secondary':
                            theme.colors.secondary ?? '#ff5722',
                          '--preview-background':
                            theme.colors.background ?? '#ffffff',
                          '--preview-text': theme.colors.text ?? '#1e293b',
                        } as React.CSSProperties
                      }
                    >
                      <div className="theme-preview-header">
                        <div className="theme-preview-nav">
                          <div className="theme-preview-logo" />
                          <div className="theme-preview-links">
                            <span />
                            <span />
                            <span />
                          </div>
                        </div>
                      </div>
                      <div className="theme-preview-hero">
                        <div className="theme-preview-title" />
                        <div className="theme-preview-subtitle" />
                        <div className="theme-preview-button" />
                      </div>
                      <div className="theme-preview-content">
                        <div className="theme-preview-card" />
                        <div className="theme-preview-card" />
                        <div className="theme-preview-card" />
                      </div>
                    </div>
                  </div>
                  <div className="theme-card-info">
                    <div className="theme-card-name">{themePreviewLabels(theme, text).name}</div>
                    {theme.description && (
                      <div className="theme-card-description">
                        {themePreviewLabels(theme, text).description}
                      </div>
                    )}
                  </div>
                  <div className="theme-card-actions">
                    {activeThemeId === theme.id ? (
                      <span className="theme-card-status">
                        {text('✓ Currently active')}
                      </span>
                    ) : (
                      <ActionButton
                        variant="primary"
                        onClick={(event) => {
                          event.stopPropagation();
                          handleActivateTheme(theme.id);
                        }}
                        disabled={activating === theme.id}
                      >
                        {activating === theme.id
                          ? text('Activating...')
                          : text('Activate')}
                      </ActionButton>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="settings-section" hidden={showAdvancedSettings}>
            <div className="settings-section-header">
              <h3>{text('Site colors')}</h3>
              {!isDemo && <p className="settings-section-description">
                {text(
                  'Changing site colors replaces existing element colors across the website. You can customize individual elements afterward.'
                )}
              </p>}
            </div>
            {appearanceLoading ? (
              <p className="settings-muted">{text('Loading colors…')}</p>
            ) : !themeConfig?.id ? (
              <p className="settings-muted">
                {text('Activate a theme to edit its colors.')}
              </p>
            ) : (
              <>
                <div className="site-palette-row">
                  {COLOR_FIELDS.map(({ key, label }) => (
                    <ColorPicker
                      key={key}
                      label={text(label)}
                      value={colorDraft[key] ?? sourceColors[key] ?? '#64748b'}
                      defaultColor={sourceColors[key]}
                      onChange={(value) => handleColorChange(key, value)}
                    />
                  ))}
                </div>
              </>
            )}
          </div>

          <div className="settings-section">
            {!showAdvancedSettings && (
              <div className="settings-section-header">
                <h3>{text('Site font')}</h3>
                <p className="settings-section-description">
                  {text(
                    'Choose one font for headings and body text across the website.'
                  )}
                </p>
              </div>
            )}
            {appearanceLoading ? (
              <p className="settings-muted">{text('Loading fonts…')}</p>
            ) : (
              <>
                {!showAdvancedSettings &&
                  (embedded ? (
                    <div className="settings-field settings-field--compact">
                      <span className="settings-field-label">
                        {text('Site font')}
                      </span>
                      <div className="site-font-dropdown">
                        <button
                          type="button"
                          className="site-font-dropdown-trigger"
                          onClick={() => setFontDropdownOpen((open) => !open)}
                          aria-expanded={fontDropdownOpen}
                          aria-controls="site-font-dropdown-menu"
                        >
                          <span
                            className="site-font-dropdown-sample"
                            style={{
                              fontFamily:
                                selectedSiteFont?.stack ?? 'var(--font-body)',
                            }}
                          >
                            {text('Beautiful ideas')}
                          </span>
                          <span className="site-font-dropdown-label">
                            {selectedSiteFont?.label ?? text('Choose a font')}
                          </span>
                          <span
                            className="site-font-dropdown-chevron"
                            aria-hidden="true"
                          >
                            ▾
                          </span>
                        </button>
                        {fontDropdownOpen && (
                          <div
                            className="site-font-dropdown-menu"
                            id="site-font-dropdown-menu"
                            role="listbox"
                            aria-label={text('Site font')}
                          >
                            {SITE_FONT_CHOICES.map((font) => (
                              <button
                                key={font.id}
                                type="button"
                                className={`site-font-option site-font-option--dropdown ${fontDraft === font.id ? 'site-font-option--active' : ''}`}
                                onClick={() => handleSelectFont(font.id)}
                                role="option"
                                aria-selected={fontDraft === font.id}
                                style={{ fontFamily: font.stack }}
                              >
                                <span className="site-font-option-sample">
                                  {text('Beautiful ideas')}
                                </span>
                                <span className="site-font-option-sub">
                                  {font.label}
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div
                      className="site-font-grid"
                      role="radiogroup"
                      aria-label={text('Site font')}
                    >
                      {SITE_FONT_CHOICES.map((font) => (
                        <button
                          key={font.id}
                          type="button"
                          className={`site-font-option ${fontDraft === font.id ? 'site-font-option--active' : ''}`}
                          onClick={() => handleSelectFont(font.id)}
                          disabled={fontSaving}
                          aria-pressed={fontDraft === font.id}
                          style={{ fontFamily: font.stack }}
                        >
                          <span className="site-font-option-sample">
                            {text('Beautiful ideas')}
                          </span>
                          <span className="site-font-option-sub">
                            {font.label}
                          </span>
                        </button>
                      ))}
                    </div>
                  ))}
                {showAdvancedSettings && (
                  <div className="custom-font-panel" id="custom-font-panel">
                    <div className="custom-font-heading">
                      <h4>{text('Custom font')}</h4>
                      <p>
                        {text(
                          'Add any Google Fonts family or upload your own font file.'
                        )}
                      </p>
                    </div>

                    <div
                      className="custom-font-source"
                      role="radiogroup"
                      aria-label={text('Custom font source')}
                    >
                      <button
                        type="button"
                        className={
                          customFontSource === 'google'
                            ? 'custom-font-source--active'
                            : ''
                        }
                        onClick={() => setCustomFontSource('google')}
                        aria-pressed={customFontSource === 'google'}
                      >
                        Google Fonts
                      </button>
                      <button
                        type="button"
                        className={
                          customFontSource === 'upload'
                            ? 'custom-font-source--active'
                            : ''
                        }
                        onClick={() => setCustomFontSource('upload')}
                        aria-pressed={customFontSource === 'upload'}
                      >
                        {text('Upload a font')}
                      </button>
                    </div>

                    {customFontSource === 'upload' && (
                      <label className="settings-field">
                        <span className="settings-field-label">
                          {text('Font file')}
                        </span>
                        <Input
                          type="file"
                          accept=".woff2,.woff,.ttf,.otf,font/woff2,font/woff,font/ttf,font/otf"
                          onChange={(event) => {
                            const file = event.target.files?.[0] ?? null;
                            setCustomFontFile(file);
                            if (file) {
                              const family = file.name
                                .replace(/\.[^.]+$/, '')
                                .replace(/[-_]+/g, ' ')
                                .replace(/\s+/g, ' ')
                                .trim();
                              setCustomFontFamily(family);
                            }
                          }}
                        />
                        <span className="settings-field-hint">
                          {text(
                            'WOFF2, WOFF, TTF, or OTF. Maximum file size: 10 MB.'
                          )}
                        </span>
                      </label>
                    )}

                    <label className="settings-field">
                      <span className="settings-field-label">
                        {text('Font family name')}
                      </span>
                      <Input
                        type="text"
                        value={customFontFamily}
                        onChange={(event) =>
                          setCustomFontFamily(event.target.value)
                        }
                        placeholder={
                          customFontSource === 'google'
                            ? text('For example: DM Sans')
                            : text('For example: My Brand Font')
                        }
                      />
                      <span className="settings-field-hint">
                        {customFontSource === 'google'
                          ? text(
                              'Enter the family name exactly as it appears on Google Fonts.'
                            )
                          : text(
                              'This is the name shown in CSS and used across the website.'
                            )}
                      </span>
                    </label>

                    {themeConfig?.custom_font && (
                      <p className="custom-font-current">
                        {text('Currently using')}{' '}
                        <strong>{themeConfig.custom_font.family}</strong>{' '}
                        {text('from')}{' '}
                        {themeConfig.custom_font.source === 'google'
                          ? 'Google Fonts'
                          : 'an uploaded file'}
                        .
                      </p>
                    )}

                    <ActionButton
                      type="button"
                      variant="primary"
                      onClick={handleSaveCustomFont}
                      disabled={fontSaving}
                    >
                      {fontSaving ? text('Saving…') : text('Use this font')}
                    </ActionButton>
                  </div>
                )}
              </>
            )}
            {appearanceError && (
              <p className="settings-error">{text(appearanceError)}</p>
            )}
          </div>
        </>
        {showAdvancedSettings && (
          <div className="settings-section">
            <div className="settings-section-header">
              <h3>{text('Date display')}</h3>
              <p className="settings-section-description">
                {text(
                  'Choose how dates appear on public pages, including blog posts and post lists.'
                )}
              </p>
            </div>
            {appearanceLoading ? (
              <p className="settings-muted">{text('Loading date settings…')}</p>
            ) : (
              <>
                <label className="settings-field">
                  <span className="settings-field-label">
                    {text('Date format')}
                  </span>
                  <NativeSelect
                    value={dateDisplayDraft.format}
                    onChange={(event) =>
                      setDateDisplayDraft((draft) => ({
                        ...draft,
                        format: event.target.value as SiteDateDisplay['format'],
                      }))
                    }
                  >
                    {DATE_FORMAT_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {text(option.label)} — {text(option.example)}
                      </option>
                    ))}
                  </NativeSelect>
                </label>

                <label className="settings-checkbox">
                  <Input
                    type="checkbox"
                    checked={dateDisplayDraft.show_time}
                    onChange={(event) =>
                      setDateDisplayDraft((draft) => ({
                        ...draft,
                        show_time: event.target.checked,
                      }))
                    }
                  />
                  <span>
                    {text('Show time when available')}
                    <small>{text('Example: 24 June 2026 at 19:12')}</small>
                  </span>
                </label>

                <div className="site-palette-actions">
                  <ActionButton
                    variant="primary"
                    onClick={handleSaveDateDisplay}
                    disabled={dateSaving}
                  >
                    {dateSaving ? text('Saving…') : text('Save date display')}
                  </ActionButton>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
