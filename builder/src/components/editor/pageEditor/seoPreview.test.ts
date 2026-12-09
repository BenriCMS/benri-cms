import { describe, expect, it } from 'vitest';
import type { SeoSettings } from '../../../api/client';
import { resolvePageSeoPreview } from './seoPreview';

const site: SeoSettings = {
  site_name: 'Example',
  site_url: 'https://example.com',
  title_template: '%page% | %site%',
  default_description: 'Site description',
  default_social_image: '/default.jpg',
  locale: 'en_US',
  twitter_card: 'summary_large_image',
  twitter_site: '',
  default_index: true,
  default_follow: true,
  robots_extra: '',
  sitemap_enabled: true,
  revision: 1,
};

describe('resolvePageSeoPreview', () => {
  it('shows effective inherited site and page values', () => {
    expect(resolvePageSeoPreview(undefined, 'About', '/about', site)).toEqual({
      title: 'About | Example',
      description: 'Site description',
      canonical: 'https://example.com/about',
      socialTitle: 'About | Example',
      socialDescription: 'Site description',
      socialImage: '/default.jpg',
    });
  });

  it('uses page and social overrides independently', () => {
    const preview = resolvePageSeoPreview(
      {
        title: 'Search title',
        description: 'Search description',
        canonical_url: 'https://canonical.example/page',
        social_title: 'Social title',
        social_description: 'Social description',
        social_image: '/social.jpg',
      },
      'About',
      '/about',
      site
    );
    expect(preview.title).toBe('Search title');
    expect(preview.canonical).toBe('https://canonical.example/page');
    expect(preview.socialTitle).toBe('Social title');
    expect(preview.socialDescription).toBe('Social description');
    expect(preview.socialImage).toBe('/social.jpg');
  });

  it('uses the public website title instead of working page names', () => {
    const preview = resolvePageSeoPreview(
      undefined,
      'Homepage draft v3',
      '/',
      site,
      '',
      'Public website'
    );
    expect(preview.title).toBe('Public website');
    expect(preview.socialTitle).toBe('Public website');
  });

  it('uses a page browser title before search and website defaults', () => {
    expect(
      resolvePageSeoPreview(
        { title: 'Search title' },
        'Working name',
        '/about',
        site,
        '  About our foundation  ',
        'Public website'
      ).title
    ).toBe('About our foundation');
    expect(
      resolvePageSeoPreview(
        { title: 'Search title' },
        'Working name',
        '/about',
        site,
        '  ',
        'Public website'
      ).title
    ).toBe('Search title');
  });

  it('keeps identity titles when the SEO plugin is absent', () => {
    expect(
      resolvePageSeoPreview(
        undefined,
        'Working name',
        '/',
        null,
        undefined,
        'Public website'
      ).title
    ).toBe('Public website');
    expect(
      resolvePageSeoPreview(undefined, 'Working name', '/', null, 'Public page')
        .title
    ).toBe('Public page');
    expect(
      resolvePageSeoPreview(
        { title: 'Inactive search title' },
        'Working name',
        '/',
        null,
        undefined,
        'Public website'
      ).title
    ).toBe('Public website');
  });

  it('preserves existing title templates until identity is configured', () => {
    expect(
      resolvePageSeoPreview(undefined, 'About', '/about', site, ' ', ' ').title
    ).toBe('About | Example');
  });

  it('uses localized placeholders only when preview content is missing', () => {
    const fallbacks = {
      title: 'Strona bez tytułu',
      description: 'Dodaj opis strony, aby zobaczyć przykładowy wygląd wyniku wyszukiwania.',
    };
    const polish = resolvePageSeoPreview(undefined, '', '/', null, undefined, undefined, fallbacks);
    expect(polish.title).toBe(fallbacks.title);
    expect(polish.description).toBe(fallbacks.description);
    expect(polish.socialTitle).toBe(fallbacks.title);
    expect(polish.socialDescription).toBe(fallbacks.description);
    const english = resolvePageSeoPreview(undefined, '', '/', null);
    expect(english.title).toBe('Untitled page');
    expect(english.description).toBe('Add a page description to preview how this result may appear.');
    expect(resolvePageSeoPreview(undefined, '', '/', { ...site, default_description: '' }, undefined, undefined, fallbacks).title).toBe('Strona bez tytułu | Example');
  });

  it('preserves authored English that happens to match a fallback message', () => {
    const englishTitle = 'Untitled page';
    const englishDescription = 'Add a page description to preview how this result may appear.';
    const seo = {
      title: englishTitle,
      description: englishDescription,
      social_title: englishTitle,
      social_description: englishDescription,
    };
    const fallback = { title: 'Strona bez tytułu', description: 'Dodaj opis strony.' };
    const preview = resolvePageSeoPreview(seo, '', '/', site, undefined, undefined, fallback);
    expect(preview.title).toBe(englishTitle);
    expect(preview.description).toBe(englishDescription);
    expect(preview.socialTitle).toBe(englishTitle);
    expect(preview.socialDescription).toBe(englishDescription);
    expect(resolvePageSeoPreview(undefined, englishTitle, '/', null, undefined, undefined, fallback).title).toBe(englishTitle);
    expect(resolvePageSeoPreview(undefined, '', '/', null, englishTitle, undefined, fallback).title).toBe(englishTitle);
    expect(resolvePageSeoPreview(undefined, '', '/', { ...site, default_description: englishDescription }, undefined, englishTitle, fallback).description).toBe(englishDescription);
    expect(seo.title).toBe(englishTitle);
  });

});
