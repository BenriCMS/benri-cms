import type { PageSeoSettings, SeoSettings } from '../../../api/client';

export interface EffectivePageSeoPreview {
  title: string;
  description: string;
  canonical: string;
  socialTitle: string;
  socialDescription: string;
  socialImage: string;
}

export interface PageSeoPreviewFallbacks {
  title?: string;
  description?: string;
}

export function resolvePageSeoPreview(
  seo: PageSeoSettings | undefined,
  pageTitle: string,
  pagePath: string,
  site: SeoSettings | null,
  browserTitle?: string,
  identityTitle?: string,
  fallbacks: PageSeoPreviewFallbacks = {}
): EffectivePageSeoPreview {
  const fallbackTitle = fallbacks.title ?? 'Untitled page';
  const fallbackDescription =
    fallbacks.description ??
    'Add a page description to preview how this result may appear.';
  const inheritedTitle = site
    ? site.title_template
        .replace('%page%', pageTitle || fallbackTitle)
        .replace('%site%', site.site_name || '')
        .replace(/\s+\|\s*$/, '')
        .trim()
    : pageTitle || fallbackTitle;
  const title =
    browserTitle?.trim() ||
    (site ? seo?.title?.trim() : '') ||
    identityTitle?.trim() ||
    inheritedTitle;
  const description =
    seo?.description?.trim() ||
    site?.default_description ||
    fallbackDescription;
  const canonical =
    seo?.canonical_url?.trim() ||
    (site?.site_url
      ? `${site.site_url.replace(/\/$/, '')}${pagePath || '/'}`
      : pagePath || '/');

  return {
    title,
    description,
    canonical,
    socialTitle: seo?.social_title?.trim() || title,
    socialDescription: seo?.social_description?.trim() || description,
    socialImage: seo?.social_image?.trim() || site?.default_social_image || '',
  };
}
