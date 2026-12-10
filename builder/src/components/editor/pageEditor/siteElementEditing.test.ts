import { describe, expect, it } from 'vitest';
import type { SiteElements } from '../../../api/client';
import { navigationWithAppearanceFallback, navigationFromCanvas, updateLegacySiteElements } from './siteElementEditing';

describe('legacy site element editing', () => {
  it('uses the legacy appearance for preview without adding it to writable navigation', () => {
    const navigation = { logo_text: 'Site' };
    const dark = { enabled: true, default_mode: 'dark' as const };
    expect(navigationWithAppearanceFallback(navigation, dark).appearance).toEqual(dark);
    expect(navigation).toEqual({ logo_text: 'Site' });
    const canvasChange = { ...navigationWithAppearanceFallback(navigation, dark), logo_text: 'New logo' };
    expect(navigationFromCanvas(canvasChange, navigation)).toEqual({ logo_text: 'New logo' });
    const explicit = { ...navigation, appearance: { ...dark, default_mode: 'light' } };
    expect(navigationWithAppearanceFallback(explicit, dark)).toBe(explicit);
  });

  it('preserves exact local overrides on content-only saves, including missing keys', () => {
    const original = { navigation: { logo_text: 'Local' } } as unknown as SiteElements;
    expect(updateLegacySiteElements(original, { logo_text: 'Local' }, { copyright: 'Shared footer' }, false, false)).toEqual(original);
    expect(updateLegacySiteElements(original, { logo_text: 'Updated' }, { copyright: 'Shared footer' }, true, false)).toEqual({ navigation: { logo_text: 'Updated' } });
  });
});
