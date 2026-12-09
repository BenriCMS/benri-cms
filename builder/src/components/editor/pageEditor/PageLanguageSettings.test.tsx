import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Page } from '../../../api/client';
import PageLanguageSettings, { translationLinkForPage } from './PageLanguageSettings';

const locale = vi.hoisted(() => ({ language: 'en' }));
vi.mock('../../../i18n', () => ({ useI18n: () => locale }));

function page(language?: string): Page {
  return {
    id: 'translated-page',
    path: '/polski',
    layout: language === undefined ? {} : { localization: { language, translations: [] } },
  } as Page;
}

describe('translation page selection', () => {
  it('uses the saved target language and stable page identity', () => {
    expect(translationLinkForPage(page('pl'), { language: 'en', translations: [] }))
      .toEqual({ link: { language: 'pl', page_id: 'translated-page' } });
  });

  it('requires an explicitly configured target language rather than inferring it from a path', () => {
    expect(translationLinkForPage(page(), { language: 'en', translations: [] }))
      .toEqual({ error: 'missing-language' });
  });

  it('rejects another page in the current language regardless of tag case', () => {
    expect(translationLinkForPage(page('en-us'), { language: 'en-US', translations: [] }))
      .toEqual({ error: 'same-language' });
  });

  it('prevents ambiguous duplicate language destinations', () => {
    expect(translationLinkForPage(page('PL'), {
      language: 'en', translations: [{ language: 'pl', page_id: 'existing-page' }],
    })).toEqual({ error: 'duplicate-language' });
  });
});

describe('page language settings', () => {
  beforeEach(() => { locale.language = 'en'; });

  it('accepts a saved language with the optional translation list omitted', () => {
    const html = renderToStaticMarkup(<PageLanguageSettings pageId="original" value={{ language: 'pl' } as any} onChange={() => {}} />);
    expect(html).toContain('value="pl"');
  });

  it('keeps existing language and page references in the settings without rewriting authored content', () => {
    const value = { language: 'pt-BR', translations: [{ language: 'pl', page_id: 'saved-page' }] };
    const onChange = vi.fn();
    const html = renderToStaticMarkup(<PageLanguageSettings pageId="original" value={value} onChange={onChange} />);
    expect(html).toContain('value="pt-BR"');
    expect(html).toContain('pl — saved-page');
    expect(html).toContain('Remove pl translation');
    expect(onChange).not.toHaveBeenCalled();
    expect(value.translations).toEqual([{ language: 'pl', page_id: 'saved-page' }]);
  });

  it('provides paired Polish instructions and labels', () => {
    locale.language = 'pl';
    const html = renderToStaticMarkup(<PageLanguageSettings pageId="original" onChange={() => {}} />);
    expect(html).toContain('Języki strony');
    expect(html).toContain('Język treści');
    expect(html).toContain('Ustaw połączenia na każdej przetłumaczonej stronie.');
    expect(html).toContain('Połącz tłumaczenie');
    expect(html).toContain('for="page-content-language"');
  });
});
