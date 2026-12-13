// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import SeoSettings from './SeoSettings';
import { seoApi, type SeoSettings as Settings } from '../../api/client';
vi.mock('../../i18n', () => ({ useI18n: () => ({ text: (s: string) => s }) }));
vi.mock('../../api/client', () => ({ seoApi: { getSettings: vi.fn(), updateSettings: vi.fn(), resetSettings: vi.fn(), validate: vi.fn() } }));
const settings: Settings = { site_name: 'Example', site_url: 'https://example.test', title_template: '%page% | %site%', default_description: 'Description', default_social_image: '/image.png', locale: 'en', twitter_card: 'summary', twitter_site: '@example', default_index: true, default_follow: true, robots_extra: '', sitemap_enabled: true, revision: 3 };
let root: Root; let host: HTMLDivElement;
beforeEach(() => {
 vi.resetAllMocks(); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); vi.spyOn(window, 'confirm').mockReturnValue(true);
 host = document.createElement('div'); document.body.append(host); root = createRoot(host);
 vi.mocked(seoApi.getSettings).mockResolvedValue({ ...settings });
 vi.mocked(seoApi.updateSettings).mockImplementation(async s => ({ ...s, revision: 4 }));
 vi.mocked(seoApi.resetSettings).mockResolvedValue({ ...settings, revision: 4 });
 vi.mocked(seoApi.validate).mockResolvedValue({ valid: true, errors: [], normalized: { ...settings, site_name: 'Normalized' } });
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
async function mount() { await act(async () => root.render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><SeoSettings /></MemoryRouter>)); }
function button(text: string) { const b = [...host.querySelectorAll('button')].find(x => x.textContent === text); expect(b, text).toBeTruthy(); return b!; }
async function click(text: string) { await act(async () => button(text).click()); }
async function change(label: string, value: string) {
 const l = [...host.querySelectorAll('label')].find(x => x.childNodes[0]?.textContent === label);
 const input = l?.querySelector('input,textarea,select') as HTMLInputElement;
 expect(input, label).toBeTruthy();
 const proto = input.tagName === 'SELECT' ? HTMLSelectElement.prototype : input.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
 Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(input, value);
 await act(async () => { input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true })); });
}
it('reports loading failure and does not show editable settings', async () => {
 vi.mocked(seoApi.getSettings).mockRejectedValue(new Error('offline')); await mount(); expect(host.textContent).toContain('Could not load SEO settings.'); expect(host.querySelector('input')).toBeNull();
});
it('updates every text setting, preview and save payload with revision', async () => {
 await mount(); expect(button('Save changes').disabled).toBe(true); expect(host.textContent).toContain('Example page | Example');
 const values = { 'Public site URL': 'https://new.example.test', 'Site name': 'New site', 'Title template': '%site%: %page%', 'Default description': 'New description', 'Locale': 'pl', 'Default image URL': '/new.png', 'Card type': 'summary_large_image', 'Site account': '@new', 'Additional robots rules': 'Disallow: /private/' };
 for (const [label, value] of Object.entries(values)) await change(label, value);
 expect(host.textContent).toContain('New site: Example page'); expect(button('Save changes').disabled).toBe(false);
 await click('Save changes');
 expect(seoApi.updateSettings).toHaveBeenCalledWith({ ...settings, site_name: 'New site', site_url: 'https://new.example.test', title_template: '%site%: %page%', default_description: 'New description', locale: 'pl', default_social_image: '/new.png', twitter_card: 'summary_large_image', twitter_site: '@new', robots_extra: 'Disallow: /private/' });
 expect(host.textContent).toContain('SEO settings saved.'); expect(button('Save changes').disabled).toBe(true);
});
it('saves explicit false values for crawling defaults', async () => {
 await mount(); for (const input of host.querySelectorAll<HTMLInputElement>('input[type=checkbox]')) act(() => input.click());
 await click('Save changes'); expect(seoApi.updateSettings).toHaveBeenCalledWith(expect.objectContaining({ default_index: false, default_follow: false, sitemap_enabled: false }));
});
it('keeps unsaved changes after save failure and allows retry', async () => {
 await mount(); await change('Site name', 'Unsaved'); vi.mocked(seoApi.updateSettings).mockRejectedValueOnce(new Error('conflict'));
 await click('Save changes'); expect(host.textContent).toContain('settings may have changed'); expect(button('Save changes').disabled).toBe(false);
 await click('Save changes'); expect(host.textContent).toContain('SEO settings saved.');
});
it('uses normalized validation output and reports errors', async () => {
 await mount(); await click('Validate configuration'); expect(host.textContent).toContain('SEO configuration is valid.'); expect(host.textContent).toContain('Example page | Normalized'); expect(button('Save changes').disabled).toBe(false);
 vi.mocked(seoApi.validate).mockResolvedValue({ valid: false, errors: ['Invalid domain.', 'Invalid robots rule.'], normalized: settings });
 await click('Validate configuration'); expect(host.textContent).toContain('Invalid domain. Invalid robots rule.');
 vi.mocked(seoApi.validate).mockRejectedValue(new Error('offline')); await click('Validate configuration'); expect(host.textContent).toContain('Could not validate SEO configuration.');
});
it('requires confirmation before revision-aware reset and handles failure', async () => {
 await mount(); vi.mocked(window.confirm).mockReturnValue(false); await click('Reset to defaults'); expect(seoApi.resetSettings).not.toHaveBeenCalled();
 vi.mocked(window.confirm).mockReturnValue(true); vi.mocked(seoApi.resetSettings).mockRejectedValueOnce(new Error('offline')); await click('Reset to defaults'); expect(host.textContent).toContain('Could not reset SEO settings.');
 await click('Reset to defaults'); expect(seoApi.resetSettings).toHaveBeenLastCalledWith(3); expect(host.textContent).toContain('SEO settings reset.'); expect(button('Save changes').disabled).toBe(true);
});
