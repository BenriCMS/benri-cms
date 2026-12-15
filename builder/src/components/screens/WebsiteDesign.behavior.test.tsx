// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import WebsiteIdentitySettings from './WebsiteIdentitySettings';
import NotFoundPageSettings from './NotFoundPageSettings';
import NotFoundPageCreateModal from './NotFoundPageCreateModal';
import { mediaApi, siteIdentityApi, pagesApi, notFoundPageApi } from '../../api/client';
import { createFavicon } from './favicon';
vi.mock('../../i18n', () => ({ useI18n: () => ({ text: (s: string) => s }) }));
vi.mock('../../api/client', () => ({ siteIdentityApi: { get: vi.fn(), update: vi.fn() }, mediaApi: { upload: vi.fn() }, pagesApi: { list: vi.fn(), create: vi.fn() }, notFoundPageApi: { get: vi.fn(), update: vi.fn() } }));
vi.mock('./favicon', () => ({ createFavicon: vi.fn() }));
vi.mock('../form/MediaPicker', () => ({ default: ({ label, value, onChange }: any) => <label>{label}<input aria-label={label} value={value} onChange={event => onChange(event.target.value)} /></label> }));
let root: Root; let host: HTMLDivElement;
const pages = [{ id: 'home', path: '/', title: 'Home' }, { id: 'nested', path: '/nested/deep', layout: { title: 'Nested' } }, { id: 'plain', path: '/plain' }];
function Location() { return <output>{useLocation().pathname}</output>; }
beforeEach(() => {
 vi.resetAllMocks(); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
 vi.mocked(siteIdentityApi.get).mockResolvedValue({ title: 'Saved site', favicon_url: '/saved.ico' });
 vi.mocked(siteIdentityApi.update).mockImplementation(async value => value);
 vi.mocked(pagesApi.list).mockResolvedValue(pages as any); vi.mocked(notFoundPageApi.get).mockResolvedValue({ page_id: 'home' }); vi.mocked(notFoundPageApi.update).mockImplementation(async page_id => ({ page_id }));
 vi.mocked(pagesApi.create).mockImplementation(async page => page as any);
 vi.mocked(createFavicon).mockResolvedValue(new File(['ico'], 'favicon.ico', { type: 'image/x-icon' })); vi.mocked(mediaApi.upload).mockResolvedValue({ url: '/uploads/favicon.ico' } as any);
 host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });
async function mount(element: React.ReactNode) { await act(async () => root.render(<MemoryRouter>{element}<Location /></MemoryRouter>)); }
async function click(name: string) { const result = [...document.querySelectorAll<HTMLButtonElement>('button')].find(e => e.textContent?.trim() === name); expect(result, name).toBeTruthy(); await act(async () => result!.click()); }
async function change(input: HTMLInputElement | HTMLSelectElement, value: string) { Object.getOwnPropertyDescriptor(input instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype, 'value')!.set!.call(input, value); await act(async () => input.dispatchEvent(new Event(input instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }))); }
async function submit() { await act(async () => host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))); }
it('keeps saved identity untouched until a dirty draft is saved and trims submitted text', async () => {
 const saved = vi.fn(); await mount(<WebsiteIdentitySettings onSaved={saved} />); expect(host.querySelector<HTMLButtonElement>('button[type=submit]')!.disabled).toBe(true);
 await change(host.querySelector<HTMLInputElement>('input[type=text]')!, '  New site  '); await submit();
 expect(siteIdentityApi.update).toHaveBeenCalledWith({ title: 'New site', favicon_url: '/saved.ico' }); expect(createFavicon).not.toHaveBeenCalled(); expect(saved).toHaveBeenCalledWith({ title: 'New site', favicon_url: '/saved.ico' }); expect(host.textContent).toContain('Website identity saved.');
});
it('converts a newly selected favicon before saving the uploaded URL and supports clearing it', async () => {
 await mount(<WebsiteIdentitySettings />); await change(host.querySelector<HTMLInputElement>('[aria-label=Favicon]')!, '/new.png'); await submit();
 expect(createFavicon).toHaveBeenCalledWith('/new.png'); expect(mediaApi.upload).toHaveBeenCalledWith(expect.any(File)); expect(siteIdentityApi.update).toHaveBeenCalledWith({ title: 'Saved site', favicon_url: '/uploads/favicon.ico' });
 await change(host.querySelector<HTMLInputElement>('[aria-label=Favicon]')!, ''); await submit(); expect(createFavicon).toHaveBeenCalledOnce(); expect(siteIdentityApi.update).toHaveBeenLastCalledWith({ title: 'Saved site', favicon_url: '' });
});
it('validates identity bounds and retains drafts after conversion or save failure', async () => {
 await mount(<WebsiteIdentitySettings />); await change(host.querySelector<HTMLInputElement>('input[type=text]')!, 'x'.repeat(201)); await submit(); expect(siteIdentityApi.update).not.toHaveBeenCalled(); expect(host.textContent).toContain('at most 200 characters');
 await change(host.querySelector<HTMLInputElement>('input[type=text]')!, 'Draft'); await change(host.querySelector<HTMLInputElement>('[aria-label=Favicon]')!, '/new.png'); vi.mocked(createFavicon).mockRejectedValueOnce(new Error('decode failed')); await submit(); expect(host.textContent).toContain('Could not create the favicon'); expect(siteIdentityApi.update).not.toHaveBeenCalled();
 vi.mocked(siteIdentityApi.update).mockRejectedValueOnce(new Error('offline')); await submit(); expect(host.textContent).toContain('Could not save website identity'); await submit(); expect(host.textContent).toContain('Website identity saved');
});
it('retries identity loading after a recoverable error', async () => {
 vi.mocked(siteIdentityApi.get).mockRejectedValueOnce(new Error('offline')); await mount(<WebsiteIdentitySettings />); expect(host.textContent).toContain('Could not load website identity'); await click('Retry'); expect(host.querySelector<HTMLInputElement>('input[type=text]')!.value).toBe('Saved site');
});
it('persists an existing 404 choice or restores the default and keeps test links deeper than every saved route', async () => {
 await mount(<NotFoundPageSettings />); expect(host.textContent).toContain('Active design:Home'); const link = host.querySelector<HTMLAnchorElement>('.not-found-settings__test')!; expect(link.pathname.split('/').filter(Boolean)).toHaveLength(3); expect(link.target).toBe('_blank');
 const select = host.querySelector('select')!; await change(select, 'nested'); expect(notFoundPageApi.update).toHaveBeenCalledWith('nested'); expect(host.textContent).toContain('Active design:Nested'); await change(select, ''); expect(notFoundPageApi.update).toHaveBeenLastCalledWith(null); expect(host.textContent).toContain('default page not found message');
 await change(select, 'plain'); await click('Edit page not found'); expect(host.querySelector('output')!.textContent).toBe('/pages/plain');
});
it('keeps the previous 404 design selected after a failed save and supports retry', async () => {
 await mount(<NotFoundPageSettings />); vi.mocked(notFoundPageApi.update).mockRejectedValueOnce(new Error('offline')); await change(host.querySelector('select')!, 'nested'); expect(host.textContent).toContain('Could not save your choice'); expect(host.querySelector('select')!.value).toBe('home'); await change(host.querySelector('select')!, 'nested'); expect(host.textContent).toContain('settings saved');
});
it('explains unavailable 404 designs and load failures', async () => {
 vi.mocked(notFoundPageApi.get).mockResolvedValue({ page_id: 'deleted' }); await mount(<NotFoundPageSettings />); expect(host.textContent).toContain('selected page is unavailable'); await click('Create page not found'); expect(document.querySelector('[role=dialog]')).not.toBeNull();
});
it('disables choosing a design when no page list could be loaded', async () => {
 vi.mocked(pagesApi.list).mockRejectedValueOnce(new Error('offline')); await mount(<NotFoundPageSettings />); expect(host.querySelector('[role=alert]')!.textContent).toContain('Could not load'); expect(host.querySelector('select')!.disabled).toBe(true);
});
it('creates a unique 404 route and retries selecting the same page after partial success', async () => {
 vi.mocked(pagesApi.list).mockResolvedValue([{ id: 'a', path: '/404' }, { id: 'b', path: '/404-2' }] as any); vi.mocked(notFoundPageApi.update).mockRejectedValueOnce(new Error('offline')); const created = vi.fn(); const close = vi.fn();
 await mount(<NotFoundPageCreateModal isOpen onOpenChange={close} onCreated={created} />); await click('Create not found'); const page = vi.mocked(pagesApi.create).mock.calls[0][0]; expect(page.path).toBe('/404-3'); expect(page.layout.seo).toEqual({ index: false, include_in_sitemap: false }); expect(created).not.toHaveBeenCalled(); expect(document.querySelector('[role=alert]')!.textContent).toContain('same page');
 await click('Retry'); expect(pagesApi.create).toHaveBeenCalledOnce(); expect(notFoundPageApi.update).toHaveBeenLastCalledWith(page.id); expect(created).toHaveBeenCalledWith(page); expect(close).toHaveBeenCalledWith(false);
});
it('supports cancel and create failure recovery, and navigates to the new design by default', async () => {
 const close = vi.fn(); await mount(<NotFoundPageCreateModal isOpen onOpenChange={close} />); await click('Cancel'); expect(close).toHaveBeenCalledWith(false);
 vi.mocked(pagesApi.create).mockRejectedValueOnce(new Error('offline')); await click('Create not found'); expect(document.querySelector('[role=alert]')!.textContent).toContain('Could not create'); await click('Create not found'); expect(host.querySelector('output')!.textContent).toMatch(/^\/pages\/page-/);
});
