// @vitest-environment happy-dom
import { act, type ComponentProps } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AxiosError } from 'axios';
import PageList from './PageList';
import { notFoundPageApi, pagesApi, siteElementsApi, templatesApi, type Page, type PageTemplate } from '../../api/client';

const boundary = vi.hoisted(() => ({
  navigate: vi.fn(),
  role: 'admin' as 'admin' | 'editor',
  language: 'en' as 'en' | 'pl',
  drop: undefined as ComponentProps<typeof import('@dnd-kit/core').DndContext>['onDragEnd'],
}));
vi.mock('react-router-dom', async (importOriginal) => ({
  ...await importOriginal<typeof import('react-router-dom')>(), useNavigate: () => boundary.navigate,
}));
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ user: { role: boundary.role } }) }));
vi.mock('../../contexts/AdminPreferencesContext', () => ({ useAdminPreferences: () => ({ preferences: { language: boundary.language } }) }));
vi.mock('@dnd-kit/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@dnd-kit/core')>();
  return { ...actual, DndContext: (props: ComponentProps<typeof actual.DndContext>) => {
    boundary.drop = props.onDragEnd;
    return <actual.DndContext {...props} />;
  } };
});

let root: Root;
let container: HTMLDivElement;
let pages: Page[];
const template: PageTemplate = {
  id: 'landing', name: 'CMS Landing Page', description: 'Starter design', icon: 'layout',
  layout: { title: 'Starter headline', root: { type: 'container', id: 'starter-root', flex: {}, children: [] } as any },
  site_elements: { navigation: { logo_text: 'Starter brand' }, footer: { tagline: 'Starter footer' } },
};
beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  boundary.role = 'admin'; boundary.language = 'en'; boundary.navigate.mockReset(); boundary.drop = undefined;
  pages = [{ id: 'home', path: '/' }, { id: 'about', path: '/company/about', title: 'About us' }, { id: 'faq', path: '/help/faq' }];
  vi.spyOn(pagesApi, 'list').mockImplementation(async () => pages);
  vi.spyOn(pagesApi, 'getOrder').mockResolvedValue(['about', 'home']);
  vi.spyOn(pagesApi, 'saveOrder').mockResolvedValue(undefined);
  vi.spyOn(pagesApi, 'create').mockImplementation(async (page) => page);
  vi.spyOn(pagesApi, 'delete').mockImplementation(async (id) => { pages = pages.filter((page) => page.id !== id); });
  vi.spyOn(notFoundPageApi, 'get').mockResolvedValue({ page_id: null });
  vi.spyOn(notFoundPageApi, 'update').mockImplementation(async (page_id) => ({ page_id }));
  vi.spyOn(templatesApi, 'list').mockResolvedValue({ templates: [template, { id: 'blog-page', name: 'Blog Page', icon: 'file-text', description: 'Blog starter' }, { id: 'custom', name: 'Custom design', icon: 'file' }] });
  vi.spyOn(templatesApi, 'get').mockResolvedValue(structuredClone(template));
  vi.spyOn(siteElementsApi, 'get').mockResolvedValue({ navigation: {}, footer: {} });
  vi.spyOn(siteElementsApi, 'update').mockResolvedValue(undefined);
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  vi.spyOn(window, 'alert').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.restoreAllMocks(); });
async function mount() { await act(async () => root.render(<PageList />)); }
async function click(element: Element) { await act(async () => element.dispatchEvent(new MouseEvent('click', { bubbles: true }))); }
function query<T extends Element = HTMLElement>(selector: string): T { const item = document.querySelector<T>(selector); expect(item, selector).not.toBeNull(); return item!; }
function button(name: string, scope: ParentNode = document) { const item = [...scope.querySelectorAll<HTMLButtonElement>('button')].find((item) => item.textContent?.trim() === name); expect(item, name).toBeDefined(); return item!; }
async function input(element: HTMLInputElement, value: string) { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(element, value); await act(async () => { element.dispatchEvent(new Event('input', { bubbles: true })); element.dispatchEvent(new Event('change', { bubbles: true })); }); }
function field(name: string) { const label = [...document.querySelectorAll('label')].find((label) => label.textContent === name); expect(label, name).toBeDefined(); return document.getElementById(label!.htmlFor) as HTMLInputElement; }
async function menu() { await click(query('.page-list-header button')); }
async function createDialog() { await menu(); const item = [...document.querySelectorAll('[role="menuitem"]')].find((item) => item.textContent === 'Create page'); expect(item).toBeDefined(); await click(item!); expect(query('[role="dialog"]').textContent).toContain('Create New Page'); }
function templateButton(name: string) { const item = [...document.querySelectorAll('.template-card')].find((item) => item.querySelector('.template-card-name')?.textContent === name); expect(item, name).toBeDefined(); return item!; }
async function drag(active: string, over: string | null) { await act(async () => boundary.drop!({ active: { id: active }, over: over ? { id: over } : null } as never)); }
const names = () => [...container.querySelectorAll('.page-list-item h3')].map((item) => item.textContent);

describe('page loading and personal order', () => {
  it('applies saved order, uses route names when titles are absent, and opens an existing page', async () => {
    await mount(); expect(names()).toEqual(['About us', 'Home', 'faq']);
    await click(button('Edit', query('.page-list-item')));
    expect(boundary.navigate).toHaveBeenCalledWith('/pages/about');
  });
  it('saves drag order and ignores missing, unchanged and unknown drop targets', async () => {
    await mount(); await drag('home', 'about');
    expect(names()).toEqual(['Home', 'About us', 'faq']); expect(pagesApi.saveOrder).toHaveBeenCalledWith(['home', 'about', 'faq']);
    expect(query('[role="status"]').textContent).toContain('Page order saved');
    vi.mocked(pagesApi.saveOrder).mockClear();
    await drag('home', null); await drag('home', 'home'); await drag('unknown', 'home'); await drag('home', 'unknown');
    expect(pagesApi.saveOrder).not.toHaveBeenCalled();
  });
  it('restores previous order after a persistence failure', async () => {
    vi.mocked(pagesApi.saveOrder).mockRejectedValueOnce(new Error('offline')); await mount(); await drag('home', 'about');
    expect(names()).toEqual(['About us', 'Home', 'faq']); expect(query('[role="status"]').textContent).toContain('previous order was restored');
  });
  it('blocks additional moves and deletion while order saving is pending', async () => {
    let complete!: () => void;
    vi.mocked(pagesApi.saveOrder).mockImplementationOnce(() => new Promise<void>((resolve) => { complete = resolve; }));
    await mount(); await drag('home', 'about');
    expect([...container.querySelectorAll<HTMLButtonElement>('.page-drag-handle')].every((item) => item.disabled)).toBe(true);
    expect(button('Delete', query('.page-list-item')).disabled).toBe(true);
    await drag('faq', 'home'); expect(pagesApi.saveOrder).toHaveBeenCalledOnce();
    await act(async () => complete());
    expect(button('Delete', query('.page-list-item')).disabled).toBe(false);
  });
  it('keeps pages accessible but disables ordering when personal order could not be loaded', async () => {
    vi.mocked(pagesApi.getOrder).mockRejectedValueOnce(new Error('offline')); await mount();
    expect(names()).toEqual(['Home', 'About us', 'faq']); expect(query('[role="status"]').textContent).toContain('Could not load your page order');
    await drag('home', 'faq'); expect(pagesApi.saveOrder).not.toHaveBeenCalled();
    expect([...container.querySelectorAll<HTMLButtonElement>('.page-drag-handle')].every((item) => item.disabled)).toBe(true);
  });
  it('ends the loader when page retrieval fails', async () => {
    vi.mocked(pagesApi.list).mockRejectedValueOnce(new Error('offline')); await mount();
    expect(container.querySelector('.page-list-loading')).toBeNull(); expect(container.textContent).toContain('No pages yet'); expect(console.error).toHaveBeenCalled();
  });
});

describe('page creation and templates', () => {
  it('creates a blank page with its working name and route and navigates to it', async () => {
    await mount(); await createDialog(); await input(field('Working name'), 'About our team'); await input(field('Route (URL path)'), '/team');
    await click(button('Create Page', query('[role="dialog"]')));
    expect(pagesApi.create).toHaveBeenCalledWith(expect.objectContaining({ path: '/team', layout: expect.objectContaining({ title: 'About our team', root: expect.objectContaining({ type: 'container', children: [] }) }) }));
    const created = vi.mocked(pagesApi.create).mock.calls[0][0]; expect(boundary.navigate).toHaveBeenCalledWith(`/pages/${created.id}`);
    expect(siteElementsApi.get).not.toHaveBeenCalled(); expect(document.querySelector('[role="dialog"]')).toBeNull();
  });
  it('rejects a route without a leading slash and disables an empty route', async () => {
    await mount(); await createDialog(); await input(field('Route (URL path)'), 'team'); await click(button('Create Page', query('[role="dialog"]')));
    expect(window.alert).toHaveBeenCalledWith('Route must start with /'); expect(pagesApi.create).not.toHaveBeenCalled();
    await input(field('Route (URL path)'), ''); expect(button('Create Page', query('[role="dialog"]')).disabled).toBe(true);
  });
  it('chooses a collision-free blog route and preserves an explicitly edited route across template selection', async () => {
    pages.push({ id: 'blog', path: '/blog' }, { id: 'blog-2', path: '/blog-2' }); await mount(); await createDialog();
    await click(templateButton('Blog Page')); expect(field('Route (URL path)').value).toBe('/blog-3');
    await click(templateButton('Blank Page')); expect(field('Route (URL path)').value).toBe('/');
    await input(field('Route (URL path)'), '/authored-route'); await click(templateButton('Blog Page')); expect(field('Route (URL path)').value).toBe('/authored-route');
  });
  it('uses the template title by default and initializes only missing shared elements for an administrator', async () => {
    await mount(); await createDialog(); await click(templateButton('CMS Landing Page')); await click(button('Create Page', query('[role="dialog"]')));
    expect(pagesApi.create).toHaveBeenCalledWith(expect.objectContaining({ layout: expect.objectContaining({ title: 'Starter headline', root: expect.objectContaining({ id: 'starter-root' }) }) }));
    expect(siteElementsApi.update).toHaveBeenCalledWith(template.site_elements, { onlyIfMissing: true }); expect(boundary.navigate).toHaveBeenCalledOnce();
  });
  it('preserves existing global navigation/footer instead of replacing authored settings', async () => {
    vi.mocked(siteElementsApi.get).mockResolvedValue({ navigation: { logo_text: 'Authored' }, footer: { tagline: 'Authored' } });
    await mount(); await createDialog(); await click(templateButton('CMS Landing Page')); await click(button('Create Page', query('[role="dialog"]')));
    expect(siteElementsApi.update).not.toHaveBeenCalled(); expect(boundary.navigate).toHaveBeenCalledOnce();
  });
  it('allows an editor to use a template without changing administrator-owned site settings', async () => {
    boundary.role = 'editor'; await mount(); await createDialog(); await click(templateButton('CMS Landing Page')); await input(field('Working name'), 'Editor title'); await click(button('Create Page', query('[role="dialog"]')));
    expect(siteElementsApi.get).not.toHaveBeenCalled(); expect(siteElementsApi.update).not.toHaveBeenCalled(); expect(pagesApi.create).toHaveBeenCalledWith(expect.objectContaining({ layout: expect.objectContaining({ title: 'Editor title' }) }));
  });
  it('opens the created page after shared-settings initialization fails and reports partial success', async () => {
    vi.mocked(siteElementsApi.get).mockRejectedValueOnce(new Error('offline'));
    await mount(); await createDialog(); await click(templateButton('CMS Landing Page')); await click(button('Create Page', query('[role="dialog"]')));
    expect(pagesApi.create).toHaveBeenCalledOnce(); expect(boundary.navigate).toHaveBeenCalledOnce(); expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(window.alert).toHaveBeenCalledWith(expect.stringContaining('The page was created, but its starter navigation and footer'));
  });
  it('falls back to a blank layout if the selected template cannot be retrieved', async () => {
    vi.mocked(templatesApi.get).mockRejectedValueOnce(new Error('offline'));
    await mount(); await createDialog(); await click(templateButton('CMS Landing Page')); await input(field('Working name'), 'Fallback page'); await click(button('Create Page', query('[role="dialog"]')));
    expect(pagesApi.create).toHaveBeenCalledWith(expect.objectContaining({ layout: expect.objectContaining({ title: 'Fallback page', root: expect.objectContaining({ children: [] }) }) })); expect(siteElementsApi.get).not.toHaveBeenCalled();
  });
  it.each([['/', 500, 'The / route already exists'], ['/custom', 500, 'The route "/custom" may already exist'], ['/custom', 403, 'Failed to create page']] as const)('keeps the create dialog open after HTTP %s/%s failure', async (path, status, message) => {
    vi.mocked(pagesApi.create).mockRejectedValueOnce(new AxiosError('Request failed', undefined, undefined, undefined, { status } as any));
    await mount(); await createDialog(); await input(field('Route (URL path)'), path); await click(button('Create Page', query('[role="dialog"]')));
    expect(window.alert).toHaveBeenCalledWith(expect.stringContaining(message)); expect(boundary.navigate).not.toHaveBeenCalled(); expect(document.querySelector('[role="dialog"]')).not.toBeNull();
  });
  it('resets the working fields when a cancelled creation is reopened', async () => {
    await mount(); await createDialog(); await input(field('Working name'), 'Discard'); await input(field('Route (URL path)'), '/discard'); await click(button('Cancel', query('[role="dialog"]')));
    await createDialog(); expect(field('Working name').value).toBe(''); expect(field('Route (URL path)').value).toBe('/'); expect(query('.template-card--selected').textContent).toContain('Blank Page');
  });
});

describe('page deletion and not-found controls', () => {
  it('honors deletion cancellation and reloads the list after confirmed deletion', async () => {
    await mount(); vi.mocked(window.confirm).mockReturnValueOnce(false); await click(button('Delete', query('.page-list-item'))); expect(pagesApi.delete).not.toHaveBeenCalled();
    await click(button('Delete', query('.page-list-item'))); expect(pagesApi.delete).toHaveBeenCalledWith('about'); expect(names()).toEqual(['Home', 'faq']); expect(pagesApi.list).toHaveBeenCalledTimes(2);
  });
  it('reports delete errors without removing the page from the list', async () => {
    vi.mocked(pagesApi.delete).mockRejectedValueOnce(new Error('offline')); await mount(); await click(button('Delete', query('.page-list-item')));
    expect(window.alert).toHaveBeenCalledWith('Failed to delete page'); expect(names()).toEqual(['About us', 'Home', 'faq']);
  });
  it('marks a configured not-found page and generates a deeper test URL than existing routes', async () => {
    vi.mocked(notFoundPageApi.get).mockResolvedValue({ page_id: 'faq' }); await mount();
    expect(container.textContent).toContain('Page not found'); const link = query<HTMLAnchorElement>('.page-list-item-actions a');
    expect(link.getAttribute('href')?.split('/').filter(Boolean)).toHaveLength(3); expect(link.target).toBe('_blank');
    await menu(); expect(document.querySelector('[role="menu"]')?.textContent).not.toContain('Create not found');
  });
  it.each(['editor', 'unavailable-settings'] as const)('hides not-found creation for %s', async (state) => {
    if (state === 'editor') boundary.role = 'editor'; else vi.mocked(notFoundPageApi.get).mockRejectedValueOnce(new Error('offline'));
    await mount(); await menu(); expect(document.querySelector('[role="menu"]')?.textContent).not.toContain('Create not found');
  });
  it('lets an administrator create and assign a missing-page design from the menu', async () => {
    await mount(); await menu(); const item = [...document.querySelectorAll('[role="menuitem"]')].find((item) => item.textContent === 'Create not found'); expect(item).toBeDefined(); await click(item!);
    await click(button('Create not found', query('[role="dialog"]')));
    const created = vi.mocked(pagesApi.create).mock.calls[0][0]; expect(created.path).toBe('/404'); expect(notFoundPageApi.update).toHaveBeenCalledWith(created.id); expect(boundary.navigate).toHaveBeenCalledWith(`/pages/${created.id}`); expect(container.textContent).toContain('Page not found');
  });
});

describe('page-list loading and not-found recovery', () => {
  it('keeps the blank-page option usable while templates are loading and after an empty response', async () => {
    let complete!: (value: { templates: [] }) => void;
    vi.mocked(templatesApi.list).mockImplementationOnce(() => new Promise((resolve) => { complete = resolve; }));
    await mount(); await createDialog();
    expect(document.querySelector('.template-loading')?.textContent).toContain('Loading templates');
    expect(templateButton('Blank Page')).toBeDefined();
    await act(async () => complete({ templates: [] }));
    expect(document.querySelector('.template-loading')).toBeNull();
    expect(document.querySelectorAll('.template-card')).toHaveLength(1);
    await click(button('Create Page', query('[role="dialog"]')));
    expect(pagesApi.create).toHaveBeenCalledOnce();
  });

  it('can create a blank page even when template discovery fails', async () => {
    vi.mocked(templatesApi.list).mockRejectedValueOnce(new Error('offline'));
    await mount(); await createDialog();
    expect(document.querySelectorAll('.template-card')).toHaveLength(1);
    await click(button('Create Page', query('[role="dialog"]')));
    expect(pagesApi.create).toHaveBeenCalledWith(expect.objectContaining({ path: '/', layout: expect.objectContaining({ root: expect.objectContaining({ children: [] }) }) }));
  });

  it('uses the normal blog route when it is available and returns to the default route for another template', async () => {
    pages = [{ id: 'only', path: '/only', title: 'Only page' }];
    await mount(); expect(query<HTMLButtonElement>('.page-drag-handle').disabled).toBe(true);
    await createDialog(); await click(templateButton('Blog Page'));
    expect(field('Route (URL path)').value).toBe('/blog');
    await click(templateButton('Custom design'));
    expect(field('Route (URL path)').value).toBe('/');
  });

  it('allows replacing a stale not-found reference but reuses an already-created page if assigning it must be retried', async () => {
    vi.mocked(notFoundPageApi.get).mockResolvedValue({ page_id: 'deleted-page' });
    vi.mocked(notFoundPageApi.update).mockRejectedValueOnce(new Error('offline'));
    pages.push({ id: 'existing404', path: '/404' }, { id: 'existing404-2', path: '/404-2' });
    await mount(); await menu();
    const item = [...document.querySelectorAll('[role="menuitem"]')].find((item) => item.textContent === 'Create not found');
    expect(item).toBeDefined(); await click(item!);
    await click(button('Create not found', query('[role="dialog"]')));
    expect(pagesApi.create).toHaveBeenCalledOnce();
    expect(vi.mocked(pagesApi.create).mock.calls[0][0].path).toBe('/404-3');
    expect(boundary.navigate).not.toHaveBeenCalled();
    expect(query('[role="alert"]').textContent).toContain('Your page was created, but could not be set');
    await click(button('Retry', query('[role="dialog"]')));
    expect(pagesApi.create).toHaveBeenCalledOnce(); expect(notFoundPageApi.update).toHaveBeenCalledTimes(2);
    expect(boundary.navigate).toHaveBeenCalledOnce(); expect(document.querySelector('[role="dialog"]')).toBeNull();
  });
});
