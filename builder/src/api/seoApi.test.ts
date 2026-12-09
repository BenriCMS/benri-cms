import { beforeEach, describe, expect, it, vi } from 'vitest';
import axios from 'axios';
import { pagesApi, seoApi, type SeoSettings } from './client';

vi.mock('axios', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
}));

const settings: SeoSettings = {
  site_name: 'Example',
  site_url: 'https://example.com',
  title_template: '%page% | %site%',
  default_description: '',
  default_social_image: '',
  locale: 'en_US',
  twitter_card: 'summary_large_image',
  twitter_site: '',
  default_index: true,
  default_follow: true,
  robots_extra: '',
  sitemap_enabled: true,
  revision: 1,
};

describe('SEO API contracts', () => {
  beforeEach(() => vi.clearAllMocks());

  it('validates settings and returns normalized values', async () => {
    vi.mocked(axios.post).mockResolvedValue({
      data: { valid: true, errors: [], normalized: settings },
    });
    await expect(seoApi.validate(settings)).resolves.toEqual({
      valid: true,
      errors: [],
      normalized: settings,
    });
    expect(axios.post).toHaveBeenCalledWith('/api/plugins/seo/validate', settings);
  });

  it('requests the server-composed page SEO preview', async () => {
    vi.mocked(axios.get).mockResolvedValue({
      data: { id: 'about', path: '/about', head_html: '<meta name="robots" content="noindex, nofollow">' },
    });
    const preview = await pagesApi.seoPreview('about');
    expect(preview.head_html).toContain('noindex, nofollow');
    expect(axios.get).toHaveBeenCalledWith('/api/pages/about/seo-preview');
  });
});
