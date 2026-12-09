import { beforeEach, describe, expect, it, vi } from 'vitest';
import axios from 'axios';
import { notFoundPageApi } from './client';
import { createNotFoundLayout } from '../components/screens/NotFoundPageSettings';

vi.mock('axios', () => ({ default: { get: vi.fn(), put: vi.fn() } }));

describe('Page not found configuration', () => {
  beforeEach(() => vi.clearAllMocks());

  it('loads and persists the selected page, including clearing the selection', async () => {
    vi.mocked(axios.get).mockResolvedValue({ data: { page_id: 'page-404' } });
    await expect(notFoundPageApi.get()).resolves.toEqual({ page_id: 'page-404' });
    expect(axios.get).toHaveBeenCalledWith('/api/site/not-found-page');
    vi.mocked(axios.put).mockResolvedValue({ data: { page_id: null } });
    await expect(notFoundPageApi.update(null)).resolves.toEqual({ page_id: null });
    expect(axios.put).toHaveBeenCalledWith('/api/site/not-found-page', {
      page_id: null,
    });
  });

  it('creates an editable starter with a home link and shared site elements', () => {
    const layout = createNotFoundLayout('missing');
    expect(layout.hideNavigation).not.toBe(true);
    expect(layout.hideFooter).not.toBe(true);
    expect(layout.seo).toMatchObject({ index: false, include_in_sitemap: false });
    expect(layout.root?.children).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          plugin: 'text-block',
          data: expect.objectContaining({
            content: expect.stringContaining('<h1>Page not found</h1>'),
          }),
        }),
        expect.objectContaining({
          plugin: 'button',
          data: expect.objectContaining({ url: '/', text: 'Back to home' }),
        }),
      ])
    );
  });
});
