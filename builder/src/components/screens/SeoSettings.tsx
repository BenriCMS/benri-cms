import { ActionButton, Input, Textarea, NativeSelect } from '../ui/primitives';
import { useI18n } from '../../i18n';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { seoApi, type SeoSettings as SeoSettingsValue } from '../../api/client';
import './SeoSettings.css';

export default function SeoSettings() {
  const { text } = useI18n();
  const [settings, setSettings] = useState<SeoSettingsValue | null>(null);
  const [saved, setSaved] = useState<SeoSettingsValue | null>(null);
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    seoApi
      .getSettings()
      .then((value) => {
        setSettings(value);
        setSaved(value);
      })
      .catch(() => setMessage('Could not load SEO settings.'));
  }, []);

  const dirty = useMemo(
    () => JSON.stringify(settings) !== JSON.stringify(saved),
    [settings, saved]
  );

  const update = <K extends keyof SeoSettingsValue>(
    key: K,
    value: SeoSettingsValue[K]
  ) =>
    setSettings((current) =>
      current ? { ...current, [key]: value } : current
    );

  const save = async () => {
    if (!settings) return;
    setWorking(true);
    setMessage('');
    try {
      const next = await seoApi.updateSettings(settings);
      setSettings(next);
      setSaved(next);
      setMessage('SEO settings saved.');
    } catch {
      setMessage(
        'Could not save. The settings may have changed in another tab.'
      );
    } finally {
      setWorking(false);
    }
  };

  const reset = async () => {
    if (!settings || !window.confirm(text('Reset all SEO defaults?'))) return;
    setWorking(true);
    try {
      const next = await seoApi.resetSettings(settings.revision);
      setSettings(next);
      setSaved(next);
      setMessage('SEO settings reset.');
    } catch {
      setMessage('Could not reset SEO settings.');
    } finally {
      setWorking(false);
    }
  };

  const validate = async () => {
    if (!settings) return;
    setWorking(true);
    try {
      const result = await seoApi.validate(settings);
      setSettings(result.normalized);
      setMessage(
        result.valid ? 'SEO configuration is valid.' : result.errors.join(' ')
      );
    } catch {
      setMessage('Could not validate SEO configuration.');
    } finally {
      setWorking(false);
    }
  };

  if (!settings) {
    return (
      <div className="seo-settings">
        <p>{text(message || 'Loading SEO settings…')}</p>
      </div>
    );
  }

  const exampleTitle = settings.title_template
    .replace('%page%', text('Example page'))
    .replace('%site%', settings.site_name || text('Your site'));

  return (
    <div className="seo-settings">
      <header className="seo-settings-header">
        <div>
          <Link to="/plugins">{text('← Plugins')}</Link>
          <h1>{text('SEO')}</h1>
          <p>
            {text(
              'Set defaults for search results, social sharing, and crawling.'
            )}
          </p>
        </div>
        <ActionButton
          variant="primary"
          type="button"
          disabled={!dirty || working}
          onClick={save}
        >
          {working ? text('Saving…') : text('Save changes')}
        </ActionButton>
      </header>

      {message && (
        <div className="seo-settings-message" role="status">
          {text(message)}
        </div>
      )}

      <div className="seo-settings-grid">
        <section className="seo-settings-card">
          <h2>{text('Site identity')}</h2>
          <label>
            {text('Public site URL')}
            <Input
              value={settings.site_url}
              onChange={(event) => update('site_url', event.target.value)}
              placeholder="https://example.com"
            />
          </label>
          <small>
            {text(
              'Deployed site domain used for menu paths, canonical links, and the sitemap.'
            )}
          </small>
          <label>
            {text('Site name')}
            <Input
              value={settings.site_name}
              maxLength={120}
              onChange={(event) => update('site_name', event.target.value)}
            />
          </label>
          <label>
            {text('Title template')}
            <Input
              value={settings.title_template}
              maxLength={160}
              onChange={(event) => update('title_template', event.target.value)}
            />
          </label>
          <small>{text('Available tokens: %page% and %site%.')}</small>
          <label>
            {text('Default description')}
            <Textarea
              value={settings.default_description}
              maxLength={500}
              rows={4}
              onChange={(event) =>
                update('default_description', event.target.value)
              }
            />
          </label>
          <label>
            {text('Locale')}
            <Input
              value={settings.locale}
              maxLength={32}
              onChange={(event) => update('locale', event.target.value)}
            />
          </label>
        </section>

        <section className="seo-settings-card">
          <h2>{text('Social sharing')}</h2>
          <label>
            {text('Default image URL')}
            <Input
              value={settings.default_social_image}
              maxLength={2048}
              onChange={(event) =>
                update('default_social_image', event.target.value)
              }
              placeholder="/uploads/social-card.jpg"
            />
          </label>
          <label>
            {text('Card type')}
            <NativeSelect
              value={settings.twitter_card}
              onChange={(event) =>
                update(
                  'twitter_card',
                  event.target.value as SeoSettingsValue['twitter_card']
                )
              }
            >
              <option value="summary_large_image">{text('Large image')}</option>
              <option value="summary">{text('Summary')}</option>
            </NativeSelect>
          </label>
          <label>
            {text('Site account')}
            <Input
              value={settings.twitter_site}
              maxLength={64}
              onChange={(event) => update('twitter_site', event.target.value)}
              placeholder="@example"
            />
          </label>
          <div className="seo-preview">
            <span>{settings.site_url || 'https://example.com'}</span>
            <strong>{exampleTitle}</strong>
            <p>
              {text(
                settings.default_description ||
                  'Your default search description appears here.'
              )}
            </p>
          </div>
        </section>

        <section className="seo-settings-card">
          <h2>{text('Crawling')}</h2>
          <label className="seo-check">
            <Input
              type="checkbox"
              checked={settings.default_index}
              onChange={(event) =>
                update('default_index', event.target.checked)
              }
            />
            <span>{text('Index pages by default')}</span>
          </label>
          <label className="seo-check">
            <Input
              type="checkbox"
              checked={settings.default_follow}
              onChange={(event) =>
                update('default_follow', event.target.checked)
              }
            />
            <span>{text('Follow links by default')}</span>
          </label>
          <label className="seo-check">
            <Input
              type="checkbox"
              checked={settings.sitemap_enabled}
              onChange={(event) =>
                update('sitemap_enabled', event.target.checked)
              }
            />
            <span>{text('Publish XML sitemap')}</span>
          </label>
          <label>
            {text('Additional robots rules')}
            <Textarea
              value={settings.robots_extra}
              maxLength={8192}
              rows={6}
              onChange={(event) => update('robots_extra', event.target.value)}
              placeholder={'User-agent: *\nDisallow: /private/'}
            />
          </label>
          <small>
            {text(
              'Up to 100 User-agent, Allow, or Disallow directives. Paths must begin with /.'
            )}
          </small>
          <div className="seo-tools">
            <ActionButton type="button" disabled={working} onClick={validate}>
              {text('Validate configuration')}
            </ActionButton>
            <a href="/robots.txt" target="_blank" rel="noreferrer">
              {text('Open robots.txt')}
            </a>
            <a href="/sitemap.xml" target="_blank" rel="noreferrer">
              {text('Open sitemap.xml')}
            </a>
          </div>
        </section>
      </div>

      <ActionButton
        variant="danger"
        type="button"
        disabled={working}
        onClick={reset}
      >
        {text('Reset to defaults')}
      </ActionButton>
    </div>
  );
}
