import { useEffect, useRef, useState } from 'react';
import { pagesApi, type Page } from '../../../api/client';
import { useI18n } from '../../../i18n';
import { ActionButton, Input, NativeSelect } from '../../ui/primitives';

export interface PageLocalizationSettings {
  language: string;
  translations: Array<{ language: string; page_id: string }>;
}

type LinkError = 'missing-language' | 'same-language' | 'duplicate-language';

/** Use the target's saved language instead of guessing it from its URL or name. */
export function translationLinkForPage(
  page: Page,
  current: PageLocalizationSettings
): { link?: PageLocalizationSettings['translations'][number]; error?: LinkError } {
  const localization = (page.layout as { localization?: PageLocalizationSettings } | undefined)
    ?.localization;
  const language = localization?.language?.trim();
  if (!language) return { error: 'missing-language' };
  if (language.toLowerCase() === current.language.trim().toLowerCase()) {
    return { error: 'same-language' };
  }
  if (current.translations.some((item) => item.language.toLowerCase() === language.toLowerCase())) {
    return { error: 'duplicate-language' };
  }
  return { link: { language, page_id: page.id } };
}

export default function PageLanguageSettings({
  value,
  onChange,
  pageId,
}: {
  value?: PageLocalizationSettings;
  onChange: (value: PageLocalizationSettings) => void;
  pageId: string;
}) {
  const { language: interfaceLanguage } = useI18n();
  const t = (en: string, pl: string) => interfaceLanguage === 'pl' ? pl : en;
  const current = { ...value, language: value?.language || '', translations: value?.translations || [] };
  const [pages, setPages] = useState<Page[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [loading, setLoading] = useState(true);
  const [linking, setLinking] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [linkError, setLinkError] = useState<LinkError | 'request' | null>(null);
  const activeRequest = useRef(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(false);
    setLinking(false);
    setLinkError(null);
    setSelectedId('');
    pagesApi.list().then(
      (items) => { if (active) setPages(items); },
      () => { if (active) setLoadError(true); }
    ).finally(() => { if (active) setLoading(false); });
    return () => { active = false; activeRequest.current += 1; };
  }, [pageId]);

  const linkTranslation = async () => {
    if (!selectedId || linking || !current.language.trim()) return;
    setLinking(true);
    setLinkError(null);
    const request = ++activeRequest.current;
    try {
      const page = await pagesApi.get(selectedId);
      if (request !== activeRequest.current) return;
      const result = translationLinkForPage(page, current);
      if (result.error) {
        setLinkError(result.error);
      } else if (result.link) {
        onChange({ ...current, translations: [...current.translations, result.link] });
        setSelectedId('');
      }
    } catch {
      if (request === activeRequest.current) setLinkError('request');
    } finally {
      if (request === activeRequest.current) setLinking(false);
    }
  };

  const errorMessages: Record<LinkError | 'request', string> = {
    'missing-language': t(
      'Set and save the language on the selected page first.',
      'Najpierw ustaw i zapisz język na wybranej stronie.'
    ),
    'same-language': t(
      'Choose a page in a different language.',
      'Wybierz stronę w innym języku.'
    ),
    'duplicate-language': t(
      'A translation for this language is already linked. Remove it before choosing another page.',
      'Tłumaczenie w tym języku jest już połączone. Usuń je przed wybraniem innej strony.'
    ),
    request: t('Could not load the selected page. Try again.', 'Nie udało się wczytać wybranej strony. Spróbuj ponownie.'),
  };

  return (
    <div className="page-settings-section">
      <div className="page-settings-section-title">
        {t('Page languages', 'Języki strony')}
      </div>
      <div className="page-settings-fields">
        <div className="page-settings-field">
          <label htmlFor="page-content-language">{t('Content language', 'Język treści')}</label>
          <Input
            id="page-content-language"
            value={current.language}
            onChange={(event) => onChange({ ...current, language: event.target.value })}
            placeholder="en, pl, de, pt-BR…"
            maxLength={63}
            autoCapitalize="none"
            spellCheck={false}
            aria-describedby="page-content-language-hint"
            disabled={linking}
          />
          <span id="page-content-language-hint" className="page-settings-hint">
            {t(
              'Use a language code such as en or pl. This describes the content; it does not translate it.',
              'Podaj kod języka, np. en lub pl. Określa on język treści, ale jej nie tłumaczy.'
            )}
          </span>
        </div>
        <p className="page-settings-hint">
          {t(
            'Create a separate page for each language, save its content language, then link it here. Linked translations appear in the public navigation. Configure links on each translated page. Navigation and footer edits apply to this page only once its language is set.',
            'Utwórz osobną stronę dla każdego języka, zapisz jej język treści, a następnie połącz ją tutaj. Połączone tłumaczenia pojawią się w publicznej nawigacji. Ustaw połączenia na każdej przetłumaczonej stronie. Po ustawieniu języka zmiany nawigacji i stopki dotyczą tylko tej strony.'
          )}
        </p>
        {current.translations.length > 0 && (
          <ul aria-label={t('Linked translations', 'Połączone tłumaczenia')}>
            {current.translations.map((item, index) => {
              const target = pages.find((page) => page.id === item.page_id);
              return (
                <li key={`${item.language}:${item.page_id}`}>
                  <span>{item.language} — {target?.path || item.page_id}</span>{' '}
                  <ActionButton
                    size="sm"
                    variant="ghost"
                    disabled={linking}
                    aria-label={t(`Remove ${item.language} translation`, `Usuń tłumaczenie ${item.language}`)}
                    onClick={() => onChange({
                      ...current,
                      translations: current.translations.filter((_, position) => position !== index),
                    })}
                  >
                    {t('Remove', 'Usuń')}
                  </ActionButton>
                </li>
              );
            })}
          </ul>
        )}
        <div className="page-settings-field">
          <label htmlFor="page-translation-target">{t('Translated page', 'Przetłumaczona strona')}</label>
          <NativeSelect
            id="page-translation-target"
            value={selectedId}
            disabled={loading || loadError || linking || !current.language.trim()}
            onChange={(event) => { setSelectedId(event.target.value); setLinkError(null); }}
          >
            <option value="">{loading ? t('Loading pages…', 'Ładowanie stron…') : t('Choose a page', 'Wybierz stronę')}</option>
            {pages.filter((page) => page.id !== pageId && !current.translations.some((item) => item.page_id === page.id))
              .map((page) => <option key={page.id} value={page.id}>{page.title || page.path} ({page.path})</option>)}
          </NativeSelect>
        </div>
        <ActionButton
          size="sm"
          disabled={!selectedId || linking || !current.language.trim() || current.translations.length >= 30}
          onClick={linkTranslation}
        >
          {linking ? t('Linking…', 'Łączenie…') : t('Link translation', 'Połącz tłumaczenie')}
        </ActionButton>
        {loadError && <p role="alert">{t('Could not load pages. Reopen this page to try again.', 'Nie udało się wczytać stron. Otwórz tę stronę ponownie, aby spróbować jeszcze raz.')}</p>}
        {linkError && <p role="alert">{errorMessages[linkError]}</p>}
      </div>
    </div>
  );
}
