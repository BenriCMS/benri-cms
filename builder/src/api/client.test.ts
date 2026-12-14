import { beforeEach, expect, it, vi } from 'vitest';
import axios from 'axios';
import { pagesApi, pluginsApi, collectionsApi, mediaApi, themesApi, templatesApi, siteElementsApi, type PageLayout, cookieConsentApi } from './client';
vi.mock('axios', () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
beforeEach(() => {
 vi.resetAllMocks();
 for (const fn of [axios.get, axios.post, axios.put, axios.delete]) vi.mocked(fn).mockResolvedValue({ data: { id: 'fixture' } });
});
it.each([pagesApi.list, () => collectionsApi.listItems('posts')])('accepts paginated and legacy list responses and treats malformed lists as empty', async load => {
 for (const data of [{ items: [{ id: 'a' }], total: 1 }, [{ id: 'a' }]]) { vi.mocked(axios.get).mockResolvedValueOnce({ data }); await expect(load()).resolves.toEqual([{ id: 'a' }]); }
 for (const data of [null, {}, { items: null }]) { vi.mocked(axios.get).mockResolvedValueOnce({ data }); await expect(load()).resolves.toEqual([]); }
});
it('preserves empty paths, omits unspecified paths and forwards preview abort signals', async () => {
 const layout: PageLayout = { title: 'Saved', root: { type: 'container' as const, id: 'root', flex: { display: 'flex', flexDirection: 'column', flexWrap: 'nowrap', justifyContent: 'flex-start', alignItems: 'stretch' }, children: [] } };
 await pagesApi.update('home', layout); expect(axios.put).toHaveBeenLastCalledWith('/api/pages/home', { layout });
 await pagesApi.update('home', layout, ''); expect(axios.put).toHaveBeenLastCalledWith('/api/pages/home', { layout, path: '' });
 const controller = new AbortController(); const block = { id: 'block', plugin: 'text-block', data: { content: '<p>Hello</p>' } };
 await pagesApi.renderBlock(block, controller.signal); expect(axios.post).toHaveBeenLastCalledWith('/api/render-block', { block }, { responseType: 'text', signal: controller.signal });
 await pagesApi.preview('home'); expect(axios.get).toHaveBeenLastCalledWith('/api/preview/home', { responseType: 'text' });
 await expect(pagesApi.get('home')).resolves.toEqual({ id: 'fixture' }); expect(axios.get).toHaveBeenLastCalledWith('/api/pages/home');
 await expect(pagesApi.create({ id: 'home', path: '/', layout })).resolves.toEqual({ id: 'fixture' }); expect(axios.post).toHaveBeenLastCalledWith('/api/pages', { id: 'home', path: '/', layout });
 await pagesApi.delete('home'); expect(axios.delete).toHaveBeenLastCalledWith('/api/pages/home');
});
it('normalizes missing global navigation/footer and supports conditional initialization', async () => {
 vi.mocked(axios.get).mockResolvedValueOnce({ data: null }); await expect(siteElementsApi.get()).resolves.toEqual({ navigation: {}, footer: {} });
 vi.mocked(axios.get).mockResolvedValueOnce({ data: { navigation: { items: [] }, footer: { text: 'Saved' } } }); await expect(siteElementsApi.get()).resolves.toEqual({ navigation: { items: [] }, footer: { text: 'Saved' } });
 await siteElementsApi.update({ navigation: { items: [] } }, { onlyIfMissing: true }); expect(axios.put).toHaveBeenLastCalledWith('/api/site-elements', { navigation: { items: [] }, only_if_missing: true });
 await siteElementsApi.update({ footer: {} }); expect(axios.put).toHaveBeenLastCalledWith('/api/site-elements', { footer: {} });
});
it('encodes media filenames, handles missing items and submits binary files as multipart data', async () => {
 vi.mocked(axios.get).mockResolvedValueOnce({ data: {} }); await expect(mediaApi.list()).resolves.toEqual([]);
 vi.mocked(axios.get).mockResolvedValueOnce({ data: { items: [{ url: '/a.png' }] } }); await expect(mediaApi.list()).resolves.toEqual([{ url: '/a.png' }]);
 await mediaApi.delete('image #1.png'); expect(axios.delete).toHaveBeenLastCalledWith('/api/media/image%20%231.png');
 const file = new File(['image'], 'image.png', { type: 'image/png' }); await mediaApi.upload(file);
 const [url, body] = vi.mocked(axios.post).mock.lastCall!; expect(url).toBe('/api/media/upload'); expect((body as FormData).get('file')).toBe(file);
});
it('keeps content collection item envelopes distinct from schemas', async () => {
 await expect(collectionsApi.list()).resolves.toEqual({ id: 'fixture' }); expect(axios.get).toHaveBeenLastCalledWith('/api/collections');
 await collectionsApi.get('posts'); expect(axios.get).toHaveBeenLastCalledWith('/api/collections/posts');
 await collectionsApi.create('posts', { properties: { title: { type: 'string' } } }); expect(axios.post).toHaveBeenLastCalledWith('/api/collections', { name: 'posts', schema: { properties: { title: { type: 'string' } } } });
 await collectionsApi.getItem('posts', 'article'); expect(axios.get).toHaveBeenLastCalledWith('/api/collections/posts/items/article');
 await collectionsApi.createItem('posts', { id: 'article', data: { title: 'Title' } }); expect(axios.post).toHaveBeenLastCalledWith('/api/collections/posts/items', { id: 'article', data: { title: 'Title' } });
 await collectionsApi.updateItem('posts', 'article', { title: 'Edited' }); expect(axios.put).toHaveBeenLastCalledWith('/api/collections/posts/items/article', { data: { title: 'Edited' } });
 await collectionsApi.deleteItem('posts', 'article'); expect(axios.delete).toHaveBeenLastCalledWith('/api/collections/posts/items/article');
});
it('keeps plugin lifecycle operations on the install/enable/disable/update endpoints', async () => {
 await pluginsApi.list(); expect(axios.get).toHaveBeenLastCalledWith('/api/plugins');
 await pluginsApi.get('seo'); expect(axios.get).toHaveBeenLastCalledWith('/api/plugins/seo');
 for (const [action, path] of [[pluginsApi.install, 'install'], [pluginsApi.enable, 'enable'], [pluginsApi.disable, 'disable'], [pluginsApi.update, 'update']] as const) { await action('seo'); expect(axios.post).toHaveBeenLastCalledWith('/api/plugins/seo/' + path); }
 await pluginsApi.uninstall('seo'); expect(axios.delete).toHaveBeenLastCalledWith('/api/plugins/seo/install');
});
it('submits consent revisions with reset and integration changes', async () => {
 await cookieConsentApi.getSettings(); expect(axios.get).toHaveBeenLastCalledWith('/api/plugins/cookie-consent/settings');
 await cookieConsentApi.resetSettings(12); expect(axios.delete).toHaveBeenLastCalledWith('/api/plugins/cookie-consent/settings', { params: { revision: 12 } });
 await cookieConsentApi.updateIntegrations([], 5); expect(axios.put).toHaveBeenLastCalledWith('/api/plugins/cookie-consent/integrations', { items: [], revision: 5 });
 await cookieConsentApi.getIntegrations(); expect(axios.get).toHaveBeenLastCalledWith('/api/plugins/cookie-consent/integrations');
 await cookieConsentApi.getDiagnostics(); expect(axios.get).toHaveBeenLastCalledWith('/api/plugins/cookie-consent/diagnostics');
});
it('requests fresh theme CSS with a revision and no-cache header', async () => {
 vi.spyOn(Date, 'now').mockReturnValue(12345);
 for (const [action, url] of [[themesApi.getActiveCss, '/api/theme/css'], [themesApi.getPagePluginCss, '/api/page/plugin-css']] as const) { await action(); expect(axios.get).toHaveBeenLastCalledWith(url, { responseType: 'text', params: { revision: 12345 }, headers: { 'Cache-Control': 'no-cache' } }); }
 vi.restoreAllMocks();
});
it('serializes site fonts as a JSON string and custom fonts as named multipart fields', async () => {
 await themesApi.putThemeSiteFont('inter'); expect(axios.put).toHaveBeenLastCalledWith('/api/theme/site-font', '"inter"', { headers: { 'Content-Type': 'application/json' } });
 const file = new File(['font'], 'custom.woff2'); await themesApi.uploadCustomFont(file, 'Custom'); const [url, body] = vi.mocked(axios.post).mock.lastCall!; expect(url).toBe('/api/theme/custom-font/upload'); expect((body as FormData).get('family')).toBe('Custom'); expect((body as FormData).get('file')).toBe(file);
 await themesApi.putGoogleFont('Custom'); expect(axios.put).toHaveBeenLastCalledWith('/api/theme/custom-font/google', { family: 'Custom' });
 await themesApi.deleteCustomFont(); expect(axios.delete).toHaveBeenLastCalledWith('/api/theme/custom-font');
 await themesApi.deleteThemeSiteFont(); expect(axios.delete).toHaveBeenLastCalledWith('/api/theme/site-font');
 await themesApi.putSiteDateDisplay({ format: 'year-month-day', show_time: true }); expect(axios.put).toHaveBeenLastCalledWith('/api/theme/date-display', { format: 'year-month-day', show_time: true });
 await themesApi.putThemeColors({ primary: '#abcdef' }); expect(axios.put).toHaveBeenLastCalledWith('/api/theme/colors', { primary: '#abcdef' });
 await themesApi.deleteThemeColorOverrides(); expect(axios.delete).toHaveBeenLastCalledWith('/api/theme/colors');
});
it('loads theme and template resources through their separate scopes', async () => {
 for (const [action, url] of [[themesApi.list, '/api/themes'], [themesApi.getActiveConfig, '/api/theme/config'], [templatesApi.list, '/api/templates']] as const) { await expect(action()).resolves.toEqual({ id: 'fixture' }); expect(axios.get).toHaveBeenLastCalledWith(url); }
 await themesApi.get('benri'); expect(axios.get).toHaveBeenLastCalledWith('/api/themes/benri');
 await themesApi.activate('benri'); expect(axios.post).toHaveBeenLastCalledWith('/api/themes/benri/activate');
 await themesApi.getCss('benri'); expect(axios.get).toHaveBeenLastCalledWith('/api/themes/benri/css', { responseType: 'text' });
 await templatesApi.get('home'); expect(axios.get).toHaveBeenLastCalledWith('/api/templates/home');
 await templatesApi.getFromTheme('benri', 'home'); expect(axios.get).toHaveBeenLastCalledWith('/api/themes/benri/templates/home');
});

it('sends palette draft revisions as request metadata, including zero, without altering layouts', async () => {
 const layout: PageLayout = { title: 'Draft', root: { type: 'container', id: 'root', flex: { display: 'flex', flexDirection: 'column', flexWrap: 'nowrap', justifyContent: 'flex-start', alignItems: 'stretch' }, children: [] } };
 await pagesApi.update('home', layout, undefined, 0); expect(axios.put).toHaveBeenLastCalledWith('/api/pages/home', { layout, palette_revision: 0 });
 await pagesApi.update('home', layout, '/edited', 7); expect(axios.put).toHaveBeenLastCalledWith('/api/pages/home', { layout, path: '/edited', palette_revision: 7 });
 expect(layout).not.toHaveProperty('palette_revision');
});
it('preserves loaded shared-element palette versions and forwards them separately from authored settings', async () => {
 vi.mocked(axios.get).mockResolvedValueOnce({ data: { navigation: { title: 'Brand' }, footer: {}, palette_revision: 0 } });
 await expect(siteElementsApi.get()).resolves.toEqual({ navigation: { title: 'Brand' }, footer: {}, palette_revision: 0 });
 vi.mocked(axios.get).mockResolvedValueOnce({ data: { navigation: {}, footer: { text: 'Footer' }, palette_revision: 12 } });
 await expect(siteElementsApi.get()).resolves.toEqual({ navigation: {}, footer: { text: 'Footer' }, palette_revision: 12 });
 await siteElementsApi.update({ navigation: { text_color: '#123456' } }, { paletteRevision: 0 });
 expect(axios.put).toHaveBeenLastCalledWith('/api/site-elements', { navigation: { text_color: '#123456' }, palette_revision: 0 });
 await siteElementsApi.update({ footer: { text: 'Footer' } }, { paletteRevision: 12 });
 expect(axios.put).toHaveBeenLastCalledWith('/api/site-elements', { footer: { text: 'Footer' }, palette_revision: 12 });
});
