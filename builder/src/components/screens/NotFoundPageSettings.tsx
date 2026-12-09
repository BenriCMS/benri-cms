import { NativeSelect } from '../ui/primitives';
import { useI18n } from '../../i18n';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { notFoundPageApi, pagesApi, type Page } from '../../api/client';
import { Button } from '../ui';
import './NotFoundPageSettings.css';
import NotFoundPageCreateModal from './NotFoundPageCreateModal';

export { createNotFoundLayout } from './NotFoundPageCreateModal';

export default function NotFoundPageSettings() {
  const { text } = useI18n();
  const [pages, setPages] = useState<Page[]>([]);
  const [pageId, setPageId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [alternativesOpen, setAlternativesOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const navigate = useNavigate();
  const testPath = useMemo(() => {
    const longestPath = Math.max(
      0,
      ...pages.map((page) => page.path.split('/').filter(Boolean).length)
    );
    const segment = `page-not-found-test-${crypto.randomUUID()}`;
    return `/${Array.from({ length: longestPath + 1 }, () => segment).join('/')}`;
  }, [pages]);

  useEffect(() => {
    let active = true;
    Promise.all([pagesApi.list(), notFoundPageApi.get()])
      .then(([loadedPages, settings]) => {
        if (!active) return;
        setPages(loadedPages);
        setPageId(settings.page_id);
      })
      .catch(() => {
        if (active) {
          setError(
            'Could not load the page not found settings. Reload to try again.'
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const selectPage = async (nextPageId: string | null) => {
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const settings = await notFoundPageApi.update(nextPageId);
      setPageId(settings.page_id);
      setSaved(true);
    } catch {
      setError('Could not save your choice. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const selectedPage = pages.find((page) => page.id === pageId);
  const selectedTitle =
    selectedPage?.title || selectedPage?.layout?.title || selectedPage?.path;
  return (
    <section
      id="not-found-page"
      className="not-found-settings"
      aria-labelledby="not-found-settings-title"
    >
      <div className="not-found-settings__heading">
        <h3 id="not-found-settings-title">{text('Page not found')}</h3>
        <p>
          {text(
            "Give visitors a helpful page when they open an incorrect or missing address. Your design uses the website's theme, navigation and footer."
          )}
        </p>
      </div>
      {loading ? (
        <p role="status">{text('Loading pages...')}</p>
      ) : (
        <>
          <p className="not-found-settings__current">
            {selectedPage ? (
              <>
                {text('Active design:')}
                <strong>{selectedTitle}</strong>
              </>
            ) : pageId ? (
              text(
                'The selected page is unavailable. Create a design or choose another page below.'
              )
            ) : (
              text(
                'Your website currently shows the default page not found message.'
              )
            )}
          </p>
          <div className="not-found-settings__actions">
            {selectedPage ? (
              <Button
                variant="primary"
                onPress={() => navigate(`/pages/${selectedPage.id}`)}
                isDisabled={saving}
              >
                {text('Edit page not found')}
              </Button>
            ) : (
              <Button
                variant="primary"
                onPress={() => setCreateOpen(true)}
                isDisabled={saving}
              >
                {text('Create page not found')}
              </Button>
            )}
            {selectedPage && (
              <a
                className="not-found-settings__test"
                href={testPath}
                target="_blank"
                rel="noopener noreferrer"
              >
                {text('Test page not found')}{' '}
                <span className="not-found-settings__new-tab">
                  {text('(opens in new tab)')}
                </span>
              </a>
            )}
          </div>
          <details
            className="not-found-settings__alternatives"
            open={alternativesOpen}
            onToggle={(event) => setAlternativesOpen(event.currentTarget.open)}
          >
            <summary>
              {text('Use an existing page or restore the default')}
            </summary>
            <p>
              {text(
                'Your choice saves automatically. There is no separate settings save button.'
              )}
            </p>
            <label className="not-found-settings__field">
              <span>{text('Page to display')}</span>
              <NativeSelect
                value={pageId ?? ''}
                disabled={saving || (pages.length === 0 && !!error)}
                onChange={(event) => selectPage(event.target.value || null)}
              >
                <option value="">
                  {text('Default page not found message')}
                </option>
                {pageId && !selectedPage && (
                  <option value={pageId}>
                    {text('Selected page is unavailable')}
                  </option>
                )}
                {pages.map((page) => (
                  <option key={page.id} value={page.id}>
                    {page.title || page.layout?.title || page.path} ({page.path}
                    )
                  </option>
                ))}
              </NativeSelect>
            </label>
          </details>
          {saving && <p role="status">{text('Saving...')}</p>}
          {saved && !saving && (
            <p role="status">{text('Page not found settings saved.')}</p>
          )}
        </>
      )}
      <NotFoundPageCreateModal
        isOpen={createOpen}
        onOpenChange={setCreateOpen}
      />
      {error && (
        <p className="not-found-settings__error" role="alert">
          {text(error)}
        </p>
      )}
    </section>
  );
}
