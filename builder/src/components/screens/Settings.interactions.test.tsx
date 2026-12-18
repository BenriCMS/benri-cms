// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Settings from './Settings';
import LegacySettings from '../Settings';
import { DemoModeContext } from '../../contexts/DemoModeContext';
import { themesApi } from '../../api/client';

const themeState = vi.hoisted(() => ({ demoAppearance: undefined as any }));
const refreshTheme = vi.fn();
const setDemoAppearance = vi.fn();
vi.mock('../../contexts/AdminPreferencesContext', () => ({ useAdminPreferences: () => ({ preferences: { language: 'en' } }) }));
vi.mock('../../contexts/ThemeContext', () => ({ useTheme: () => ({ refreshTheme, setDemoAppearance, demoAppearance: themeState.demoAppearance }) }));
vi.mock('./SettingsTabs', () => ({ default: () => null }));
vi.mock('./WebsiteIdentitySettings', () => ({ default: () => null }));
vi.mock('./NotFoundPageSettings', () => ({ default: () => null }));
vi.mock('../ui/ColorPicker', () => ({ default: ({ label, value, onChange }: any) => <label>{label}<input aria-label={label} value={value} onChange={(event) => onChange(event.target.value)} /></label> }));

let root: Root;
let container: HTMLDivElement;
const config = { id: 'light', name: 'Light', colors: { primary: '#123456', secondary: '#abcdef' }, theme_source_colors: { background: '#ffffff' }, fonts: {}, site_font: 'inter' as const, date_display: { format: 'day-month-year' as const, show_time: false } };
beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  vi.spyOn(themesApi, 'list').mockResolvedValue({ active_theme_id: 'light', themes: [{ id: 'light', name: 'Light', colors: {}, description: 'Light appearance' }, { id: 'dark', name: 'Dark', colors: {} }] } as any);
  vi.spyOn(themesApi, 'getActiveConfig').mockResolvedValue(structuredClone(config));
  vi.spyOn(themesApi, 'activate').mockResolvedValue({} as any);
  vi.spyOn(themesApi, 'putThemeColors').mockResolvedValue({ ok: true });
  vi.spyOn(themesApi, 'putThemeSiteFont').mockResolvedValue({ ok: true });
  vi.spyOn(themesApi, 'putGoogleFont').mockResolvedValue({ ok: true });
  vi.spyOn(themesApi, 'uploadCustomFont').mockResolvedValue({ ok: true } as any);
  vi.spyOn(themesApi, 'putSiteDateDisplay').mockResolvedValue({ ok: true, date_display: config.date_display });
  vi.spyOn(window, 'alert').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  refreshTheme.mockReset(); setDemoAppearance.mockReset(); themeState.demoAppearance = undefined;
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.useRealTimers(); vi.restoreAllMocks(); });
function query<T extends Element = HTMLElement>(selector: string): T { const item = container.querySelector<T>(selector); expect(item, selector).not.toBeNull(); return item!; }
function button(text: string) { const item = [...container.querySelectorAll('button')].find((item) => item.textContent?.trim() === text || item.getAttribute('aria-label') === text); expect(item, text).toBeDefined(); return item!; }
async function click(item: Element) { await act(async () => item.dispatchEvent(new MouseEvent('click', { bubbles: true }))); }
async function input(item: HTMLInputElement | HTMLSelectElement, value: string) { Object.getOwnPropertyDescriptor(item instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype, 'value')!.set!.call(item, value); await act(async () => { item.dispatchEvent(new Event('input', { bubbles: true })); item.dispatchEvent(new Event('change', { bubbles: true })); }); }
async function advanced(label: string) { await click(label === 'current' ? query('.editor-advanced-toggle') : button('Use another font')); }
async function flushColor() { await act(async () => vi.advanceTimersByTimeAsync(350)); }

for (const [label, Component] of [['current', Settings], ['legacy', LegacySettings]] as const) {
  describe(`${label} site appearance`, () => {
    async function mount() { await act(async () => root.render(<Component />)); }
    it('activates a different theme, refreshes the preview, and ignores the active theme', async () => {
      await mount(); await click(query('.theme-card--active')); expect(themesApi.activate).not.toHaveBeenCalled();
      await click(button('Activate')); expect(themesApi.activate).toHaveBeenCalledWith('dark'); expect(refreshTheme).toHaveBeenCalledOnce();
      expect(container.querySelector('.theme-card--active')?.textContent).toContain('Dark');
    });
    it('reports a theme activation failure and keeps the previous active theme', async () => {
      vi.mocked(themesApi.activate).mockRejectedValueOnce(new Error('offline'));
      await mount(); await click(button('Activate'));
      expect(window.alert).toHaveBeenCalledWith('Failed to activate theme');
      expect(container.querySelector('.theme-card--active')?.textContent).toContain('Light');
    });
    it('persists edited colors while retaining other palette entries', async () => {
      await mount(); vi.useFakeTimers();
      await input(query<HTMLInputElement>('[aria-label="Primary"]'), '#654321');
      if (label === 'current') { await input(query<HTMLInputElement>('[aria-label="Primary"]'), '#665544'); await flushColor(); }
      else await click(button('Save colors'));
      expect(themesApi.putThemeColors).toHaveBeenCalledOnce();
      expect(themesApi.putThemeColors).toHaveBeenCalledWith(expect.objectContaining({ primary: label === 'current' ? '#665544' : '#654321', secondary: '#abcdef' }));
      expect(refreshTheme).toHaveBeenCalled();
    });
    it('reports color persistence errors without hiding the appearance form', async () => {
      vi.mocked(themesApi.putThemeColors).mockRejectedValueOnce(new Error('offline'));
      await mount(); vi.useFakeTimers(); await input(query<HTMLInputElement>('[aria-label="Primary"]'), '#654321');
      if (label === 'current') await flushColor(); else await click(button('Save colors'));
      expect(container.textContent).toContain('Failed to save site colors'); expect(container.querySelector('[aria-label="Primary"]')).not.toBeNull();
    });
    it('selects and saves a catalog font', async () => {
      await mount(); await click(container.querySelectorAll('.site-font-option')[1]);
      if (label === 'legacy') await click(button('Save font'));
      expect(themesApi.putThemeSiteFont).toHaveBeenCalledWith('figtree'); expect(refreshTheme).toHaveBeenCalled();
    });
    it('shows font save errors', async () => {
      vi.mocked(themesApi.putThemeSiteFont).mockRejectedValueOnce(new Error('offline'));
      await mount(); await click(container.querySelectorAll('.site-font-option')[1]); if (label === 'legacy') await click(button('Save font'));
      expect(container.textContent).toContain('Failed to save site font');
    });
    it('validates a custom font name and saves a trimmed Google Fonts family', async () => {
      await mount(); await advanced(label); await click(button('Use this font'));
      expect(container.textContent).toContain('Enter the font family name'); expect(themesApi.putGoogleFont).not.toHaveBeenCalled();
      await input(query<HTMLInputElement>('input[placeholder="For example: DM Sans"]'), '  DM Sans  '); await click(button('Use this font'));
      expect(themesApi.putGoogleFont).toHaveBeenCalledWith('DM Sans');
    });
    it('requires an uploaded file and sends the selected file with the family name', async () => {
      await mount(); await advanced(label); await click(button('Upload a font'));
      await input(query<HTMLInputElement>('input[placeholder="For example: My Brand Font"]'), 'Brand Font'); await click(button('Use this font'));
      expect(container.textContent).toContain('Choose a font file to upload');
      const file = new File(['font-data'], 'Brand-Font.woff2', { type: 'font/woff2' });
      const element = query<HTMLInputElement>('input[type="file"]'); Object.defineProperty(element, 'files', { configurable: true, value: [file] });
      await act(async () => element.dispatchEvent(new Event('change', { bubbles: true })));
      if (label === 'current') expect(query<HTMLInputElement>('input[placeholder="For example: My Brand Font"]').value).toBe('Brand Font');
      await click(button('Use this font')); expect(themesApi.uploadCustomFont).toHaveBeenCalledWith(file, 'Brand Font');
    });
    it('reports custom font upload errors', async () => {
      vi.mocked(themesApi.putGoogleFont).mockRejectedValueOnce(new Error('offline'));
      await mount(); await advanced(label); await input(query<HTMLInputElement>('input[placeholder="For example: DM Sans"]'), 'Example'); await click(button('Use this font'));
      expect(container.textContent).toContain('Failed to save the custom font');
    });
    it('persists date format and time visibility', async () => {
      await mount(); if (label === 'current') await advanced(label);
      await input(query<HTMLSelectElement>('select'), 'year-month-day'); await click(query('.settings-checkbox input[type="checkbox"]')); await click(button('Save date display'));
      expect(themesApi.putSiteDateDisplay).toHaveBeenCalledWith({ format: 'year-month-day', show_time: true });
    });
    it('reports date persistence errors', async () => {
      vi.mocked(themesApi.putSiteDateDisplay).mockRejectedValueOnce(new Error('offline'));
      await mount(); if (label === 'current') await advanced(label); await click(button('Save date display'));
      expect(container.textContent).toContain('Failed to save date display settings');
    });
    it('handles appearance loading failure and absent active themes', async () => {
      vi.mocked(themesApi.getActiveConfig).mockRejectedValue(new Error('offline'));
      await mount(); expect(container.textContent).toContain('Could not load site appearance settings'); expect(container.textContent).toContain('Activate a theme to edit its colors');
    });
  });
}

describe('embedded website appearance', () => {
  it('uses a compact font dropdown that closes after selecting a font', async () => {
    await act(async () => root.render(<Settings embedded />));
    expect(container.querySelector('.settings-header')).toBeNull();
    await click(query('.site-font-dropdown-trigger')); expect(container.querySelector('[role="listbox"]')).not.toBeNull();
    await click(container.querySelectorAll('.site-font-option')[1]);
    expect(themesApi.putThemeSiteFont).toHaveBeenCalledWith('figtree'); expect(container.querySelector('[role="listbox"]')).toBeNull();
  });
  it('cancels a pending color autosave when the settings screen is closed', async () => {
    await act(async () => root.render(<Settings embedded />)); vi.useFakeTimers();
    await input(query<HTMLInputElement>('[aria-label="Primary"]'), '#654321');
    await act(async () => root.render(<div>Closed</div>)); await flushColor();
    expect(themesApi.putThemeColors).not.toHaveBeenCalled();
  });
});

describe('demo appearance', () => {
  it('previews theme, palette and font choices locally without writing configuration', async () => {
    vi.spyOn(themesApi, 'getCss').mockResolvedValue(':root { --theme-background: #111111; }');
    await act(async () => root.render(<DemoModeContext.Provider value><Settings embedded /></DemoModeContext.Provider>));
    expect(container.querySelector('.editor-advanced-toggle')).toBeNull();
    await click(button('Activate'));
    expect(themesApi.getCss).toHaveBeenCalledWith('dark');
    expect(setDemoAppearance).toHaveBeenCalledWith(expect.objectContaining({ id: 'dark' }), expect.stringContaining('#111111'), config.colors);
    expect(themesApi.activate).not.toHaveBeenCalled();
    await input(query<HTMLInputElement>('[aria-label="Primary"]'), '#654321');
    expect(setDemoAppearance).toHaveBeenLastCalledWith(expect.objectContaining({ colors: expect.objectContaining({ primary: '#654321', secondary: '#abcdef' }) }), undefined, config.colors);
    expect(themesApi.putThemeColors).not.toHaveBeenCalled();
    await click(query('.site-font-dropdown-trigger'));
    await click(container.querySelectorAll('.site-font-option')[1]);
    expect(setDemoAppearance).toHaveBeenLastCalledWith(expect.objectContaining({ site_font: 'figtree' }), undefined, config.colors);
    expect(themesApi.putThemeSiteFont).not.toHaveBeenCalled();
  });
});

describe('demo appearance failure and request ordering', () => {
  const mountDemo = () => act(async () => root.render(<DemoModeContext.Provider value><Settings embedded /></DemoModeContext.Provider>));
  it('never persists a demo font when configuration could not load', async () => {
    vi.mocked(themesApi.getActiveConfig).mockRejectedValue(new Error('offline'));
    await mountDemo();
    await click(query('.site-font-dropdown-trigger'));
    await click(container.querySelectorAll('.site-font-option')[1]);
    expect(themesApi.putThemeSiteFont).not.toHaveBeenCalled();
    expect(setDemoAppearance).not.toHaveBeenCalled();
    expect(container.textContent).toContain('Could not load site appearance settings');
  });
  it('publishes the latest theme choice when stylesheet responses finish out of order', async () => {
    vi.mocked(themesApi.list).mockResolvedValue({ active_theme_id: 'light', themes: [
      { id: 'light', name: 'Light', colors: {} }, { id: 'dark', name: 'Dark', colors: {} }, { id: 'blue', name: 'Blue', colors: {} },
    ] } as any);
    let first!: (css: string) => void; let second!: (css: string) => void;
    vi.spyOn(themesApi, 'getCss').mockImplementation(id => new Promise(resolve => { if (id === 'dark') first = resolve; else second = resolve; }));
    await mountDemo();
    await click(container.querySelectorAll('.theme-card')[1]);
    await click(container.querySelectorAll('.theme-card')[2]);
    await act(async () => second('blue-css'));
    await act(async () => first('dark-css'));
    expect(setDemoAppearance).toHaveBeenCalledTimes(1);
    expect(setDemoAppearance).toHaveBeenCalledWith(expect.objectContaining({ id: 'blue' }), 'blue-css', config.colors);
  });
  it('keeps the selected theme when an older initial configuration request finishes late', async () => {
    let resolve!: (value: typeof config) => void;
    vi.mocked(themesApi.getActiveConfig).mockReturnValue(new Promise(r => { resolve = r; }));
    vi.mocked(themesApi.list).mockResolvedValue({ active_theme_id: 'light', themes: [
      { id: 'light', name: 'Light', colors: config.colors },
      { id: 'dark', name: 'Dark', colors: { primary: '#ddeeff' } },
    ] } as any);
    vi.spyOn(themesApi, 'getCss').mockResolvedValue('dark-css');
    setDemoAppearance.mockImplementation((selected, css) => { themeState.demoAppearance = { config: selected, css }; });
    await mountDemo(); await click(container.querySelectorAll('.theme-card')[1]);
    await mountDemo();
    await act(async () => resolve(structuredClone(config)));
    expect(query<HTMLInputElement>('[aria-label="Primary"]').value).toBe('#ddeeff');
    await click(query('.site-font-dropdown-trigger'));
    await click(container.querySelectorAll('.site-font-option')[1]);
    expect(setDemoAppearance).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'dark', colors: { primary: '#ddeeff' }, site_font: 'figtree' }), undefined, { primary: '#ddeeff' });
  });
  it('keeps a font chosen while a theme stylesheet is pending', async () => {
    let resolve!: (css: string) => void;
    vi.spyOn(themesApi, 'getCss').mockReturnValue(new Promise(r => { resolve = r; }));
    setDemoAppearance.mockImplementation((selected, css) => { themeState.demoAppearance = { config: selected, css }; });
    await mountDemo(); await click(container.querySelectorAll('.theme-card')[1]);
    await click(query('.site-font-dropdown-trigger'));
    await click(container.querySelectorAll('.site-font-option')[1]);
    await mountDemo();
    await act(async () => resolve('dark-css'));
    expect(setDemoAppearance).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'dark', site_font: 'figtree' }), 'dark-css', config.colors);
  });
  it('cancels a pending demo selection when the visitor reselects the active theme', async () => {
    let resolve!: (css: string) => void;
    vi.spyOn(themesApi, 'getCss').mockReturnValue(new Promise(r => { resolve = r; }));
    await mountDemo(); await click(container.querySelectorAll('.theme-card')[1]);
    await click(container.querySelectorAll('.theme-card')[0]);
    await act(async () => resolve('stale-css'));
    expect(setDemoAppearance).not.toHaveBeenCalled();
  });
  it.each(['resolve', 'reject'])('ignores a stylesheet %s after the demo settings unmounts', async outcome => {
    let resolve!: (css: string) => void;
    let reject!: (error: Error) => void;
    vi.spyOn(themesApi, 'getCss').mockReturnValue(new Promise((ok, r) => { resolve = ok; reject = r; }));
    await mountDemo(); await click(container.querySelectorAll('.theme-card')[1]);
    await act(async () => root.render(null));
    await act(async () => { if (outcome === 'resolve') resolve('abandoned-css'); else reject(new Error('abandoned request')); });
    expect(setDemoAppearance).not.toHaveBeenCalled();
    expect(window.alert).not.toHaveBeenCalled();
  });
});
