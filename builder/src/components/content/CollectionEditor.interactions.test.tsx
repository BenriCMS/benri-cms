// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CollectionEditor from './CollectionEditor';
import { collectionsApi, pluginsApi } from '../../api/client';

vi.mock('../../contexts/AdminPreferencesContext', () => ({ useAdminPreferences: () => ({ preferences: { language: 'en' } }) }));
vi.mock('../../contexts/ThemeContext', () => ({ useTheme: () => ({ themeColors: {} }) }));
vi.mock('../form/MediaPicker', () => ({ default: () => null }));
vi.mock('../form/DynamicForm', () => ({ default: ({ data, onChange, validationErrors }: any) => <><input aria-label="Custom title" value={data.title || ''} onChange={(event) => onChange({ ...data, title: event.target.value })} /><p>{validationErrors?.title}</p></> }));

let root: Root;
let container: HTMLDivElement;
const post = { id: 'existing', data: { title: 'Existing article', slug: 'existing-article', author: 'Writer', status: 'published', content: '<p>Useful <strong>summary</strong></p>', updated_at: '2026-01-02', featured_image: '/photo.jpg' } };
const schema = { title: 'Posts', properties: { title: { title: 'Title' }, content: { title: 'Content' }, status: {} }, required: ['title', 'content'] };
let rows: any[];
beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  rows = [structuredClone(post)];
  vi.spyOn(pluginsApi, 'list').mockResolvedValue([{ id: 'blog-core', name: 'Blog', capabilities: { db: ['blog_posts'] }, metadata: { table_schemas: { blog_posts: schema } } }] as any);
  vi.spyOn(collectionsApi, 'list').mockResolvedValue([]);
  vi.spyOn(collectionsApi, 'listItems').mockImplementation(async () => rows);
  vi.spyOn(collectionsApi, 'create').mockResolvedValue({} as any);
  vi.spyOn(collectionsApi, 'createItem').mockImplementation(async (_table, item) => { rows = [...rows, item]; });
  vi.spyOn(collectionsApi, 'updateItem').mockImplementation(async (_table, id, data) => { rows = rows.map((row) => row.id === id ? { id, data } : row); });
  vi.spyOn(collectionsApi, 'deleteItem').mockImplementation(async (_table, id) => { rows = rows.filter((row) => row.id !== id); });
  vi.spyOn(window, 'confirm').mockReturnValue(true);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.restoreAllMocks(); });
async function mount() { await act(async () => root.render(<CollectionEditor />)); }
function query<T extends Element = HTMLElement>(selector: string): T { const item = container.querySelector<T>(selector); expect(item, selector).not.toBeNull(); return item!; }
function button(text: string) { const item = [...container.querySelectorAll('button')].find((item) => item.textContent?.trim().replace(/^[←+]\s*/, '') === text || item.getAttribute('aria-label') === text); expect(item, text).toBeDefined(); return item!; }
async function click(item: Element) { await act(async () => item.dispatchEvent(new MouseEvent('click', { bubbles: true }))); }
async function input(item: HTMLInputElement | HTMLSelectElement, value: string) { Object.getOwnPropertyDescriptor(item instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype, 'value')!.set!.call(item, value); await act(async () => { item.dispatchEvent(new Event('input', { bubbles: true })); item.dispatchEvent(new Event('change', { bubbles: true })); }); }

describe('content collection management', () => {
  it('loads content from plugin tables, strips preview markup, and handles broken thumbnails', async () => {
    await mount();
    expect(container.textContent).toContain('Existing article'); expect(container.textContent).toContain('Useful summary');
    expect(collectionsApi.listItems).toHaveBeenCalledWith('blog_posts');
    const image = query<HTMLImageElement>('.item-thumbnail img');
    await act(async () => image.dispatchEvent(new Event('error')));
    expect(image.hidden).toBe(true); expect(image.parentElement?.className).toContain('item-thumbnail--empty');
  });
  it('filters by author and status and clears filters after an empty result', async () => {
    await mount();
    await input(query<HTMLInputElement>('.search-input'), 'Writer'); expect(container.querySelectorAll('.item-card')).toHaveLength(1);
    await input(query<HTMLSelectElement>('[aria-label="Filter by publishing status"]'), 'draft'); expect(container.querySelectorAll('.item-card')).toHaveLength(0);
    expect(container.textContent).toContain('No matching items');
    await click(button('Clear filters')); expect(container.querySelectorAll('.item-card')).toHaveLength(1);
    await input(query<HTMLInputElement>('.search-input'), 'summary'); expect(container.querySelectorAll('.item-card')).toHaveLength(1);
  });
  it('validates new posts before writing, then generates a unique slug and HTML when saving', async () => {
    await mount(); await click(button('New post')); await click(button('Publish'));
    expect(container.textContent).toContain('Title is required'); expect(collectionsApi.createItem).not.toHaveBeenCalled();
    await input(query<HTMLInputElement>('[aria-label="Post title"]'), 'Existing article');
    await click(query('.blog-post-block-card'));
    await click(button('Publish'));
    expect(collectionsApi.createItem).toHaveBeenCalledWith('blog_posts', expect.objectContaining({ data: expect.objectContaining({ title: 'Existing article', slug: 'existing-article-2', content: expect.stringContaining('<p'), status: 'published' }) }));
    expect(container.querySelectorAll('.item-card')).toHaveLength(2);
  });
  it('updates an existing post and keeps an explicitly saved slug', async () => {
    await mount(); await click(query('.item-card'));
    await input(query<HTMLInputElement>('[aria-label="Post title"]'), 'Renamed article'); await click(button('Publish'));
    expect(collectionsApi.updateItem).toHaveBeenCalledWith('blog_posts', 'existing', expect.objectContaining({ title: 'Renamed article', slug: 'existing-article' }));
    expect(container.textContent).toContain('Renamed article');
  });
  it('keeps new draft editors open after a successful save', async () => {
    await mount(); await click(button('New post'));
    await input(query<HTMLInputElement>('[aria-label="Post title"]'), 'Working draft'); await click(query('.blog-post-block-card')); await click(button('Save draft'));
    expect(collectionsApi.createItem).toHaveBeenCalledOnce(); expect(container.querySelector('[aria-label="Post title"]')).not.toBeNull();
    await input(query<HTMLInputElement>('[aria-label="Post title"]'), 'Working draft revised'); await click(button('Save draft'));
    expect(collectionsApi.updateItem).toHaveBeenCalledOnce(); expect(collectionsApi.createItem).toHaveBeenCalledOnce();
  });
  it('honors deletion cancellation and removes a confirmed item', async () => {
    await mount();
    vi.mocked(window.confirm).mockReturnValueOnce(false);
    await click(query('.item-actions button:last-child')); expect(collectionsApi.deleteItem).not.toHaveBeenCalled();
    await click(query('.item-actions button:last-child')); expect(collectionsApi.deleteItem).toHaveBeenCalledWith('blog_posts', 'existing');
    expect(container.textContent).toContain('No items yet');
  });
  it('shows save failures and retains the edited draft for retry', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(collectionsApi.updateItem).mockRejectedValueOnce(new Error('offline'));
    await mount(); await click(query('.item-card')); await input(query<HTMLInputElement>('[aria-label="Post title"]'), 'Retained draft'); await click(button('Publish'));
    expect(container.textContent).toContain('Unable to save this item'); expect(query<HTMLInputElement>('[aria-label="Post title"]').value).toBe('Retained draft');
    await click(button('Publish')); expect(container.textContent).toContain('Retained draft'); expect(container.querySelector('[aria-label="Post title"]')).toBeNull();
  });
  it('creates a normalized custom content type and validates its ordinary form', async () => {
    await mount(); await click(button('Advanced: custom content'));
    await input(query<HTMLInputElement>('[aria-label="Custom content type name"]'), 'Team Members'); await click(button('Create content type'));
    expect(collectionsApi.create).toHaveBeenCalledWith('team_members', expect.objectContaining({ title: 'Team Members', required: ['title'] }));
    await click(button('New team member'));
    await click(button('Create item')); expect(container.textContent).toContain('Title is required');
    await input(query<HTMLInputElement>('[aria-label="Custom title"]'), 'Member name'); await click(button('Create item'));
    expect(collectionsApi.createItem).toHaveBeenCalledWith('team_members', expect.objectContaining({ data: { title: 'Member name' } }));
  });
  it('creates and seeds the built-in blog only when no blog table exists', async () => {
    vi.mocked(pluginsApi.list).mockResolvedValue([]); rows = [];
    await mount();
    expect(collectionsApi.create).toHaveBeenCalledWith('blog_posts', expect.any(Object));
    expect(collectionsApi.createItem).toHaveBeenCalledWith('blog_posts', expect.objectContaining({ id: 'blog-editor-showcase', data: expect.objectContaining({ slug: 'blog-editor-showcase' }) }));
  });
  it('keeps content writes untouched when loading fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(pluginsApi.list).mockRejectedValue(new Error('offline'));
    await mount(); expect(container.textContent).toContain('Choose a content type'); expect(collectionsApi.create).not.toHaveBeenCalled();
  });
});
