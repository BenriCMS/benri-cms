import runtime from '../../../../../core/src/site_appearance.js?raw';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import NavigationAppearanceSettings from './NavigationAppearanceSettings';

const locale = vi.hoisted(() => ({ language: 'en' }));
vi.mock('../../../i18n', () => ({ useI18n: () => ({ ...locale, text: (message: string) => message }) }));

function visitor({ stored, dark = false, blockedStorage = false, defaultMode = 'system', legacySelect = false }: {
  stored?: string; dark?: boolean; blockedStorage?: boolean; defaultMode?: string; legacySelect?: boolean;
} = {}) {
  const events: Record<string, (event?: any) => void> = {};
  const root = {
    dataset: {} as Record<string, string>, style: {} as Record<string, string>,
    tagName: 'HTML', value: '',
    addEventListener: (name: string, handler: () => void) => { events[`root:${name}`] = handler; },
  };
  const attributes: Record<string, string> = {};
  const control = {
    value: '',
    tagName: legacySelect ? 'SELECT' : 'BUTTON',
    setAttribute: (name: string, value: string) => { attributes[name] = value; },
    addEventListener: (name: string, handler: () => void) => { events[`control:${name}`] = handler; },
  };
  const media = { matches: dark, addEventListener: (name: string, handler: () => void) => { events[`media:${name}`] = handler; } };
  const writes: [string, string][] = [];
  const context = {
    cmsAppearanceDefault: defaultMode,
    document: {
      documentElement: root,
      readyState: 'loading',
      querySelectorAll: (selector: string) => {
        // Match the root after apply() sets data-cms-appearance, just as the DOM
        // does. Broad selectors must expose accidental root event binding.
        if (selector === '[data-cms-appearance]') {
          return root.dataset.cmsAppearance ? [root, control] : [control];
        }
        if (selector === 'button[data-cms-appearance],select[data-cms-appearance]') return [control];
        return [];
      },
      addEventListener: (name: string, handler: () => void) => { events[name] = handler; },
    },
    window: {
      matchMedia: () => media,
      addEventListener: (name: string, handler: () => void) => { events[name] = handler; },
    },
    localStorage: {
      getItem: () => { if (blockedStorage) throw new Error('Storage disabled'); return stored; },
      setItem: (key: string, value: string) => { if (blockedStorage) throw new Error('Storage disabled'); writes.push([key, value]); },
    },
  };
  new Function(...Object.keys(context), runtime)(...Object.values(context));
  return { root, control, media, events, writes, attributes };
}

describe('public visitor appearance', () => {
  it('does not save a preference when an unrelated input change bubbles to html', () => {
    const page = visitor({ defaultMode: 'dark', legacySelect: true });
    page.events.DOMContentLoaded();
    // A normal input change bubbles through html, where a broad selector used
    // to register a change listener and persist the page default.
    page.events['root:change']?.({ target: { value: 'unrelated' } });
    expect(page.writes).toEqual([]);
    expect(page.events['root:change']).toBeUndefined();
    page.control.value = 'light';
    page.events['control:change']();
    expect(page.writes).toEqual([['cms.appearance', 'light']]);
  });

  it('applies the system preference before DOMContentLoaded and follows subsequent OS changes', () => {
    const page = visitor({ dark: true });
    expect(page.root.dataset.cmsAppearance).toBe('dark');
    expect(page.root.style.colorScheme).toBe('dark');
    expect(page.writes).toEqual([]);
    page.events.DOMContentLoaded();
    expect(page.attributes['aria-checked']).toBe('true');
    page.media.matches = false;
    page.events['media:change']();
    expect(page.root.dataset.cmsAppearance).toBe('light');
  });

  it('restores an explicit preference, preserves it over OS changes, and permits returning to System', () => {
    const page = visitor({ stored: 'light', dark: true, legacySelect: true });
    expect(page.root.dataset.cmsAppearance).toBe('light');
    page.events.DOMContentLoaded();
    page.events['media:change']();
    expect(page.root.dataset.cmsAppearance).toBe('light');
    page.control.value = 'system';
    page.events['control:change']();
    expect(page.root.dataset.cmsAppearance).toBe('dark');
    expect(page.writes).toEqual([['cms.appearance', 'system']]);
  });

  it('uses the configured default for invalid storage and keeps working with blocked storage', () => {
    const invalid = visitor({ stored: 'invalid', defaultMode: 'dark' });
    expect(invalid.root.dataset.cmsAppearance).toBe('dark');
    const blocked = visitor({ blockedStorage: true, dark: true });
    blocked.events.DOMContentLoaded();
    expect(() => blocked.events['control:click']()).not.toThrow();
    expect(blocked.root.dataset.cmsAppearance).toBe('light');
  });

  it('toggles the resolved appearance, remembers it, and updates the accessible switch state', () => {
    const page = visitor({ dark: true });
    page.events.DOMContentLoaded();
    expect(page.attributes['aria-checked']).toBe('true');
    page.events['control:click']();
    expect(page.root.dataset.cmsAppearance).toBe('light');
    expect(page.attributes['aria-checked']).toBe('false');
    page.media.matches = false;
    page.events['media:change']();
    page.events['control:click']();
    expect(page.root.dataset.cmsAppearance).toBe('dark');
    expect(page.attributes['aria-checked']).toBe('true');
    expect(page.writes).toEqual([['cms.appearance', 'light'], ['cms.appearance', 'dark']]);
  });

  it('synchronizes another tab and returns to the page default when preference is removed', () => {
    const page = visitor({ defaultMode: 'light' });
    page.events.storage({ key: 'cms.appearance', newValue: 'dark' });
    expect(page.root.dataset.cmsAppearance).toBe('dark');
    page.events.storage({ key: 'cms.appearance', newValue: null });
    expect(page.root.dataset.cmsAppearance).toBe('light');
  });

  it('shows default appearance tiles with paired Polish labels', () => {
    locale.language = 'en';
    const legacy = renderToStaticMarkup(<NavigationAppearanceSettings onChange={() => {}} />);
    expect(legacy).toContain('Default appearance');
    locale.language = 'pl';
    const polish = renderToStaticMarkup(<NavigationAppearanceSettings value={{ enabled: true, default_mode: 'system' }} onChange={() => {}} />);
    expect(polish).toContain('Domyślny wygląd');
    expect(polish).toContain('Zgodny z systemem');
    expect(polish).toContain('aria-pressed="true"');
  });
});
