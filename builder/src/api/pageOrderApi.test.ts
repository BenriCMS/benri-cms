import { beforeEach, expect, it, vi } from 'vitest';
import axios from 'axios';
import { pagesApi } from './client';

vi.mock('axios', () => ({ default: { get: vi.fn(), put: vi.fn() } }));
beforeEach(() => vi.clearAllMocks());

it('loads and saves personal ordering outside the page-ID routes', async () => {
  vi.mocked(axios.get).mockResolvedValue({ data: ['contact', 'home'] });
  await expect(pagesApi.getOrder()).resolves.toEqual(['contact', 'home']);
  expect(axios.get).toHaveBeenCalledWith('/api/admin/page-order');
  await pagesApi.saveOrder(['contact', 'home']);
  expect(axios.put).toHaveBeenCalledWith('/api/admin/page-order', ['contact', 'home']);
});

it('reports save failures so the list can restore the previous order', async () => {
  vi.mocked(axios.put).mockRejectedValue(new Error('save failed'));
  await expect(pagesApi.saveOrder(['home'])).rejects.toThrow('save failed');
});
