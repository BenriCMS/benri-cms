import { afterEach, describe, expect, it, vi } from 'vitest';
import axios from 'axios';
import { siteElementsApi, type SiteElements } from '../api/client';
import { initializeTemplateSiteElements } from './templateSiteElements';

const defaults = {
  navigation: { logo_text: 'BenriCMS', menu_items: [{ label: 'Docs', url: '/docs' }] },
  footer: { tagline: 'Build freely.' },
};

function client(existing: SiteElements = { navigation: {}, footer: {} }) {
  return {
    get: vi.fn().mockResolvedValue(existing),
    update: vi.fn().mockResolvedValue(undefined),
  };
}

afterEach(() => vi.restoreAllMocks());

describe('template site elements', () => {
  it('initializes both missing elements with the server preservation flag', async () => {
    const api = client();
    await initializeTemplateSiteElements(defaults, 'admin', api);
    expect(api.update).toHaveBeenCalledTimes(1);
    expect(api.update).toHaveBeenCalledWith(defaults, {
      onlyIfMissing: true,
    });
  });

  it('preserves authored navigation and initializes only the missing footer', async () => {
    const existing = { navigation: { logo_text: 'My website' }, footer: {} };
    const api = client(existing);
    await initializeTemplateSiteElements(defaults, 'admin', api);
    expect(api.update).toHaveBeenCalledTimes(1);
    expect(api.update).toHaveBeenCalledWith(
      { footer: defaults.footer },
      { onlyIfMissing: true }
    );
    expect(existing).toEqual({ navigation: { logo_text: 'My website' }, footer: {} });
    expect(defaults.navigation.logo_text).toBe('BenriCMS');
  });

  it('preserves authored footer and initializes only the missing navigation', async () => {
    const api = client({ navigation: {}, footer: { tagline: 'Our footer' } });
    await initializeTemplateSiteElements(defaults, 'admin', api);
    expect(api.update).toHaveBeenCalledTimes(1);
    expect(api.update).toHaveBeenCalledWith(
      { navigation: defaults.navigation },
      { onlyIfMissing: true }
    );
  });

  it('does not write when both elements already have saved content', async () => {
    const api = client(defaults);
    await initializeTemplateSiteElements(defaults, 'admin', api);
    expect(api.update).not.toHaveBeenCalled();
  });

  it.each(['editor', undefined] as const)(
    'does not read or write shared settings for role %s',
    async (role) => {
      const api = client();
      await initializeTemplateSiteElements(defaults, role, api);
      expect(api.get).not.toHaveBeenCalled();
      expect(api.update).not.toHaveBeenCalled();
    }
  );

  it.each([undefined, null, {}, { navigation: {}, footer: {} }])(
    'does not read or write for an absent or empty template seed',
    async (seed) => {
      const api = client();
      await initializeTemplateSiteElements(seed, 'admin', api);
      expect(api.get).not.toHaveBeenCalled();
      expect(api.update).not.toHaveBeenCalled();
    }
  );

  it('does not infer missing settings when their read fails', async () => {
    const api = client();
    api.get.mockRejectedValue(new Error('Could not read settings'));
    await expect(initializeTemplateSiteElements(defaults, 'admin', api)).rejects.toThrow(
      'Could not read settings'
    );
    expect(api.update).not.toHaveBeenCalled();
  });

  it('propagates a settings write failure to the caller', async () => {
    const api = client();
    api.update.mockRejectedValue(new Error('Could not initialize settings'));
    await expect(initializeTemplateSiteElements(defaults, 'admin', api)).rejects.toThrow(
      'Could not initialize settings'
    );
  });
});

describe('site elements update transport', () => {
  it('sends only_if_missing for template initialization', async () => {
    const put = vi.spyOn(axios, 'put').mockResolvedValue({});
    await siteElementsApi.update({ navigation: defaults.navigation }, { onlyIfMissing: true });
    expect(put).toHaveBeenCalledTimes(1);
    expect(put).toHaveBeenCalledWith('/api/site-elements', {
      navigation: defaults.navigation,
      only_if_missing: true,
    });
  });

  it('keeps ordinary editor updates unchanged', async () => {
    const put = vi.spyOn(axios, 'put').mockResolvedValue({});
    await siteElementsApi.update({ footer: defaults.footer });
    expect(put).toHaveBeenCalledTimes(1);
    expect(put).toHaveBeenCalledWith('/api/site-elements', {
      footer: defaults.footer,
    });
  });
});
