import { ActionButton, Input } from '../ui/primitives';
import { useEffect, useState, type FormEvent } from 'react';
import { mediaApi, siteIdentityApi, type SiteIdentity } from '../../api/client';
import { useI18n } from '../../i18n';
import { createFavicon } from './favicon';
import MediaPicker from '../form/MediaPicker';
import './WebsiteIdentitySettings.css';

interface WebsiteIdentitySettingsProps {
  onSaved?: (identity: SiteIdentity) => void;
}

export default function WebsiteIdentitySettings({
  onSaved,
}: WebsiteIdentitySettingsProps) {
  const { text } = useI18n();
  const [identity, setIdentity] = useState<SiteIdentity | null>(null);
  const [savedIdentity, setSavedIdentity] = useState<SiteIdentity | null>(null);
  const [loadRevision, setLoadRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [convertFavicon, setConvertFavicon] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    siteIdentityApi
      .get()
      .then((loaded) => {
        if (!active) return;
        setIdentity(loaded);
        setSavedIdentity(loaded);
        setConvertFavicon(false);
      })
      .catch(() => {
        if (active) setError('Could not load website identity.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [loadRevision]);

  const update = (changes: Partial<SiteIdentity>) => {
    setIdentity((current) => (current ? { ...current, ...changes } : current));
    setNotice('');
    if (changes.favicon_url !== undefined) {
      setConvertFavicon(Boolean(changes.favicon_url));
    }
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!identity || saving) return;
    setError('');
    setNotice('');
    const submitted = {
      title: identity.title.trim(),
      favicon_url: identity.favicon_url.trim(),
    };
    if (submitted.title.length > 200 || submitted.favicon_url.length > 2048) {
      setError(
        'Use at most 200 characters for the title and 2048 for the favicon URL.'
      );
      return;
    }
    setSaving(true);
    try {
      if (
        submitted.favicon_url &&
        (convertFavicon || submitted.favicon_url !== savedIdentity?.favicon_url)
      ) {
        try {
          const favicon = await createFavicon(submitted.favicon_url);
          const uploaded = await mediaApi.upload(favicon);
          submitted.favicon_url = uploaded.url;
        } catch {
          setError(
            'Could not create the favicon. Try another image or upload it to the media library first.'
          );
          return;
        }
      }
      const saved = await siteIdentityApi.update(submitted);
      setIdentity(saved);
      setSavedIdentity(saved);
      setConvertFavicon(false);
      setNotice('Website identity saved.');
      onSaved?.(saved);
    } catch {
      setError('Could not save website identity. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const dirty = Boolean(
    identity &&
      savedIdentity &&
      (convertFavicon ||
        identity.title !== savedIdentity.title ||
        identity.favicon_url !== savedIdentity.favicon_url)
  );

  return (
    <section className="settings-section website-identity-settings">
      <div className="settings-section-header">
        <h3>{text('Website identity')}</h3>
        <p className="settings-section-description">
          {text('Set the public title and icon shown in browser tabs.')}
        </p>
      </div>
      {error && (
        <p className="settings-error" role="alert">
          {text(error)}
        </p>
      )}
      {loading ? (
        <p role="status">{text('Loading website identity…')}</p>
      ) : !identity ? (
        <ActionButton
          variant="secondary"
          type="button"
          onClick={() => setLoadRevision((revision) => revision + 1)}
        >
          {text('Retry')}
        </ActionButton>
      ) : (
        <form onSubmit={save} aria-busy={saving}>
          <fieldset
            className="website-identity-settings__fields"
            disabled={saving}
          >
            <label className="settings-field">
              <span className="settings-field-label">
                {text('Website title')}
              </span>
              <Input
                type="text"
                maxLength={200}
                value={identity.title}
                onChange={(event) => update({ title: event.target.value })}
                aria-describedby="website-title-hint"
              />
              <span id="website-title-hint" className="settings-field-hint">
                {text(
                  'Pages can override this with their Browser title. Leave empty to keep existing page titles.'
                )}
              </span>
            </label>
            <MediaPicker
              label={text('Favicon')}
              value={identity.favicon_url}
              onChange={(favicon_url) => update({ favicon_url })}
              description={text(
                'Choose an image. Saving converts it to a favicon, keeping its proportions and transparency.'
              )}
            />
            <ActionButton
              type="submit"
              variant="primary"
              disabled={!dirty || saving}
            >
              {saving ? text('Saving…') : text('Save website identity')}
            </ActionButton>
          </fieldset>
          {notice && (
            <p className="website-identity-settings__notice" role="status">
              {text(notice)}
            </p>
          )}
        </form>
      )}
    </section>
  );
}
