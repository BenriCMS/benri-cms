// @vitest-environment happy-dom
import { act, useState } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import BlogPostEditor, { createBlogBlock } from './BlogPostEditor';
import LegacyEditor from '../BlogPostEditor';

vi.mock('../../contexts/AdminPreferencesContext', () => ({ useAdminPreferences: () => ({ preferences: { language: 'en' } }) }));
vi.mock('../../contexts/ThemeContext', () => ({ useTheme: () => ({ themeColors: {} }) }));
vi.mock('../form/MediaPicker', () => ({ default: ({ label, value, onChange, multiple }: any) => <label>{label}<input aria-label={label} value={Array.isArray(value) ? value.join(',') : value || ''} onChange={(event) => onChange(multiple ? event.target.value.split(',') : event.target.value)} /></label> }));

let root: Root;
let container: HTMLDivElement;
let latest: Record<string, any>;
const save = vi.fn();
const cancel = vi.fn();
const back = vi.fn();
beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  vi.clearAllMocks();
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); });

async function mount(Editor: typeof BlogPostEditor | typeof LegacyEditor, data: Record<string, any> = {}, extra: Record<string, any> = {}) {
  function Harness() {
    const [draft, setDraft] = useState(data);
    latest = draft;
    return <Editor item={null} data={draft} isCreating onChange={setDraft} onSave={save} onCancel={cancel} onBack={back} {...extra} />;
  }
  await act(async () => root.render(<Harness />));
}
function query<T extends Element = HTMLElement>(selector: string): T {
  const element = container.querySelector<T>(selector);
  expect(element, selector).not.toBeNull();
  return element!;
}
async function click(element: Element) { await act(async () => element.dispatchEvent(new MouseEvent('click', { bubbles: true }))); }
function button(text: string) {
  const element = [...container.querySelectorAll('button')].find((item) => item.textContent?.trim().replace(/^←\s*/, '') === text || item.getAttribute('aria-label') === text);
  expect(element, text).toBeDefined();
  return element!;
}
function field(label: string): HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement {
  const element = [...container.querySelectorAll('label')].find((item) => item.querySelector('span')?.textContent?.trim() === label)?.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>('input, textarea, select');
  expect(element, label).toBeDefined(); return element!;
}
async function input(element: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string) {
  const prototype = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : element instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(element, value);
  await act(async () => {
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

for (const [label, Editor] of [['current', BlogPostEditor], ['legacy', LegacyEditor]] as const) {
  describe(`${label} blog editor interactions`, () => {
    it('updates post fields and passes the exact edited draft to save and publish', async () => {
      await mount(Editor, { title: 'Original', status: 'draft', custom: 'preserved' });
      await input(query<HTMLInputElement>('[aria-label="Post title"]'), 'Edited post');
      await click(button('Save draft'));
      expect(save.mock.calls[0][0]).toMatchObject({ title: 'Edited post', status: 'draft', custom: 'preserved' });
      await click(button('Publish'));
      expect(save.mock.calls[1][0]).toMatchObject({ title: 'Edited post', status: 'published' });
      await click(button('Cancel')); await click(button('Back to posts'));
      expect(cancel).toHaveBeenCalledOnce(); expect(back).toHaveBeenCalledOnce();
    });
    it('adds every available block, opens its controls, edits inline fields and synchronizes saved HTML', async () => {
      await mount(Editor, { title: 'All block types', content_blocks: [], status: 'draft' });
      const count = container.querySelectorAll('.blog-post-block-card').length;
      expect(count).toBeGreaterThan(15);
      for (let index = 0; index < count; index++) {
        if (label === 'current' && index > 0) await click(query('.blog-gallery-sidebar__back'));
        await click(container.querySelectorAll('.blog-post-block-card')[index]);
        expect(latest.content_blocks).toHaveLength(index + 1);
        expect(latest.content).toBeTypeOf('string');
        const selected = query('.blog-post-block-preview--selected');
        const field = selected.querySelector<HTMLInputElement | HTMLTextAreaElement>('textarea, input:not([type="color"]):not([type="number"])');
        if (field) {
          await input(field, 'Edited authored content');
          expect(JSON.stringify(latest.content_blocks[index])).toContain('Edited authored content');
        }
      }
      expect(new Set(latest.content_blocks.map((block: any) => block.id)).size).toBe(count);
      expect(latest.content).toContain('Edited authored content');
    });
    it.each(['heading', 'list', 'quote', 'code', 'image', 'gallery', 'embed', 'media_text', 'button', 'spacer', 'columns', 'author_bio', 'cta', 'rich_text'] as const)('persists %s block settings while preserving unrelated post fields', async (type) => {
      const block = createBlogBlock(type, { id: 'target' } as any);
      if (block.type === 'columns') block.columns[0].imageUrl = '/column.jpg';
      await mount(Editor, { title: 'Untouched title', custom: 'Keep me', content_blocks: [block] }, { availableAuthors: [{ id: 'author-one', data: { name: 'Author one', bio: 'Biography', photo: '/author.jpg', website: 'https://author.test' } }] });
      await click(query('.blog-post-block-preview'));
      const sidebar = label === 'current' ? query('.blog-post-library') : query('.blog-post-inspector');
      const controls = [...sidebar.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>('input, textarea, select')];
      for (let index = 0; index < controls.length; index++) {
        const field = controls[index];
        if (field instanceof HTMLInputElement && field.type === 'radio') { if (!field.checked) await click(field); continue; }
        if (field instanceof HTMLSelectElement) {
          const option = [...field.options].find((option) => option.value !== field.value && option.value !== '');
          if (option) await input(field, option.value);
        } else {
          const value = field instanceof HTMLInputElement && ['number', 'range'].includes(field.type) ? '45' : field instanceof HTMLInputElement && field.type === 'color' ? '#123456' : `Setting ${index}`;
          await input(field, value);
        }
        expect(latest.title).toBe('Untouched title'); expect(latest.custom).toBe('Keep me'); expect(latest.content_blocks[0].id).toBe('target');
      }
      const inline = query('.blog-post-block-preview--selected');
      const inlineFields = [...inline.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input:not([type="color"]):not([type="number"]), textarea')];
      for (let index = 0; index < inlineFields.length; index++) {
        const field = inlineFields[index];
        await input(field, `Inline edit ${index}`);
        expect(JSON.stringify(latest.content_blocks[0])).toContain(`Inline edit ${index}`);
      }
      expect(latest.title).toBe('Untouched title'); expect(latest.custom).toBe('Keep me');
    });
    it('moves and removes blocks without dropping sibling content', async () => {
      await mount(Editor, { content_blocks: [createBlogBlock('paragraph', { id: 'first', text: 'First' }), createBlogBlock('paragraph', { id: 'second', text: 'Second' })] });
      await click(query('.blog-post-block-preview'));
      expect(button('↑').disabled).toBe(true);
      await click(button('↓'));
      expect(latest.content_blocks.map((block: any) => block.id)).toEqual(['second', 'first']);
      await click(query('.blog-post-block-preview--selected').querySelectorAll('button')[0]);
      expect(latest.content_blocks.map((block: any) => block.id)).toEqual(['first', 'second']);
      await click([...query('.blog-post-block-preview--selected').querySelectorAll('button')].find((item) => item.textContent === 'Remove')!);
      expect(latest.content_blocks.map((block: any) => block.id)).toEqual(['second']);
      expect(latest.content).toContain('Second'); expect(latest.content).not.toContain('First');
    });
    it('applies and resets paragraph styles in both saved data and generated HTML', async () => {
      await mount(Editor, { content_blocks: [createBlogBlock('paragraph', { text: 'Styled paragraph' })] });
      await click(query('.blog-post-block-preview'));
      await click(button('Bold')); await click(button('Italic')); await click(button('Underline')); await click(button('Strikethrough'));
      expect(latest.content_blocks[0].style).toMatchObject({ bold: true, italic: true, underline: true, strikethrough: true });
      expect(latest.content).toContain('font-weight: 700');
      expect(latest.content).toContain('text-decoration: underline line-through');
      expect(query<HTMLTextAreaElement>('.blog-post-inline-paragraph').style.textDecoration).toBe('underline line-through');
      await click(button('Strikethrough'));
      expect(latest.content_blocks[0].style.strikethrough).toBeUndefined();
      expect(latest.content_blocks[0].style.underline).toBe(true);
      await input(query<HTMLInputElement>('.blog-post-floating-size input'), '32');
      expect(latest.content_blocks[0].style.fontSize).toBe(32);
      await click(button('Reset'));
      expect(latest.content_blocks[0].style).toEqual({});
      expect(latest.content).not.toContain('font-weight');
    });
    it('adds every template and imports a media image while retaining existing blocks', async () => {
      await mount(Editor, { content_blocks: [createBlogBlock('paragraph', { id: 'existing', text: 'Existing content' })] });
      await click(button('Templates'));
      const count = container.querySelectorAll('.blog-post-template-card').length;
      expect(count).toBeGreaterThan(5);
      for (let index = 0; index < count; index++) {
        if (label === 'current' && index > 0) { await click(query('.blog-gallery-sidebar__back')); await click(button('Templates')); }
        const cards = container.querySelectorAll('.blog-post-template-card');
        expect(cards.length).toBe(count);
        await click(cards[index]);
      }
      expect(latest.content_blocks[0].id).toBe('existing');
      expect(latest.content_blocks.length).toBeGreaterThan(count);
      if (label === 'current') await click(query('.blog-gallery-sidebar__back'));
      await click(button('Media'));
      await input(query<HTMLInputElement>('.blog-post-library [aria-label="Image"]'), '/uploaded.jpg');
      await click(button('Add selected image'));
      expect(latest.content_blocks[latest.content_blocks.length - 1]).toMatchObject({ type: 'image', url: '/uploaded.jpg' });
    });
  });
}

describe('current blog publishing controls', () => {
  it('schedules a future publication and clears scheduled state when its date is removed', async () => {
    await mount(BlogPostEditor, { title: 'Schedule me', status: 'draft' });
    await click(button('Open scheduler'));
    await input(query<HTMLInputElement>('input[type="datetime-local"]'), '2099-12-01T10:30');
    expect(latest.status).toBe('scheduled');
    expect(latest.published_at).toBe(new Date('2099-12-01T10:30').toISOString());
    await click(button('Schedule'));
    expect(save.mock.calls[0][0].status).toBe('scheduled');
    await input(query<HTMLInputElement>('input[type="datetime-local"]'), '');
    expect(latest.status).toBe('draft'); expect(latest.published_at).toBe('');
  });
  it('saves with the keyboard shortcut and disables a successfully saved unchanged draft', async () => {
    await mount(BlogPostEditor, { title: 'Draft', status: 'draft' });
    await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, cancelable: true })));
    expect(save).toHaveBeenCalledOnce(); expect(button('Save draft').disabled).toBe(true);
    await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', metaKey: true })));
    expect(save).toHaveBeenCalledOnce();
    await input(query<HTMLInputElement>('[aria-label="Post title"]'), 'Changed');
    expect(button('Save draft').disabled).toBe(false);
  });
  it('keeps a failed draft save retryable', async () => {
    save.mockResolvedValueOnce(false);
    await mount(BlogPostEditor, { title: 'Draft', status: 'draft' });
    await click(button('Save draft'));
    expect(button('Save draft').disabled).toBe(false);
  });
  it('allows SEO overrides only when its plugin is enabled and preserves tri-state inheritance', async () => {
    await mount(BlogPostEditor, { title: 'SEO article' }, { seoPluginEnabled: true });
    await click(button('Open post settings'));
    expect(container.textContent).toContain('Search title');
    const indexing = [...container.querySelectorAll('label')].find((label) => label.textContent?.startsWith('Indexing'))!.querySelector('select')!;
    await input(indexing, 'noindex'); expect(latest.seo_index).toBe(false);
    await input(indexing, 'index'); expect(latest.seo_index).toBe(true);
    await input(indexing, 'inherit'); expect(latest.seo_index).toBeUndefined();
    await click(button('Hide settings'));
    expect(container.textContent).not.toContain('Search title');
  });
});


describe('blog metadata and reusable references', () => {
  it('updates current post and SEO metadata using persisted field types', async () => {
    await mount(BlogPostEditor, { title: 'Post', custom: 'Keep' }, { seoPluginEnabled: true, availableAuthors: [{ id: 'alice', data: { name: 'Alice' } }] });
    await click(button('Open post settings'));
    for (const [label, key] of [['Excerpt', 'excerpt'], ['Slug', 'slug'], ['Tags', 'tags'], ['Search title', 'seo_title'], ['Search description', 'seo_description'], ['Canonical URL', 'canonical_url'], ['Social title', 'social_title'], ['Social description', 'social_description'], ['Social image', 'social_image']] as const) {
      await input(field(label), `Saved ${label}`); expect(latest[key]).toBe(`Saved ${label}`);
    }
    await input(field('Author'), 'alice'); expect(latest).toMatchObject({ author_id: 'alice', author: 'Alice' });
    await input(field('Time read'), '12'); expect(latest.reading_time).toBe(12);
    await input(field('Time read'), ''); expect(latest.reading_time).toBe('');
    await input(field('Link following'), 'nofollow'); expect(latest.seo_follow).toBe(false);
    await input(field('Link following'), 'inherit'); expect(latest.seo_follow).toBeUndefined();
    await input(field('Sitemap inclusion'), 'exclude'); expect(latest.include_in_sitemap).toBe(false);
    await input(field('Sitemap inclusion'), 'inherit'); expect(latest.include_in_sitemap).toBeUndefined();
    await input(field('Sitemap priority'), '0.8'); expect(latest.sitemap_priority).toBe(0.8);
    await input(field('Change frequency'), 'weekly'); expect(latest.change_frequency).toBe('weekly');
    await input(query<HTMLInputElement>('input[aria-label="Featured image"]'), '/featured.jpg'); expect(latest.featured_image).toBe('/featured.jpg');
    expect(latest.custom).toBe('Keep');
  });
  it('creates an author from the selected author bio block and keeps its profile details', async () => {
    const author = { id: 'new-author', data: { name: 'New author', bio: 'Biography', photo: '/author.jpg', website: 'https://author.test' } };
    const create = vi.fn().mockResolvedValue(author);
    await mount(BlogPostEditor, { content_blocks: [createBlogBlock('author_bio')] }, { onCreateAuthor: create });
    await click(query('.blog-post-block-preview')); await click(query('.blog-author-add-button'));
    await click(button('Create and select')); expect(container.textContent).toContain('Name is required'); expect(create).not.toHaveBeenCalled();
    await input(field('Name *'), '  New author  '); await input(field('Short bio'), ' Biography ');
    await input(query<HTMLInputElement>('[aria-label="Author image (optional)"]'), '/author.jpg'); await input(field('Website (optional)'), 'https://author.test');
    await click(button('Create and select'));
    expect(create).toHaveBeenCalledWith(author.data);
    expect(latest.content_blocks[0]).toMatchObject({ authorId: 'new-author', name: 'New author', bio: 'Biography', imageUrl: '/author.jpg', website: 'https://author.test' });
    expect(latest.content).toContain('https://author.test');
  });
  it('keeps author creation errors available for retry', async () => {
    const create = vi.fn().mockRejectedValue(new Error('offline'));
    await mount(BlogPostEditor, { content_blocks: [createBlogBlock('author_bio')] }, { onCreateAuthor: create });
    await click(query('.blog-post-block-preview')); await click(query('.blog-author-add-button')); await input(field('Name *'), 'Retry author'); await click(button('Create and select'));
    expect(container.textContent).toContain('Unable to create author'); expect(field('Name *').value).toBe('Retry author');
    await click(button('Close')); expect(container.querySelector('.blog-author-quick-create')).toBeNull();
  });
  it('adds related posts, reorders them, and removes only the chosen reference', async () => {
    await mount(BlogPostEditor, { content_blocks: [createBlogBlock('related_posts')] }, { availablePosts: [{ id: 'one', data: { title: 'First post', slug: 'first', excerpt: 'First summary' } }, { id: 'two', data: { title: 'Second post', slug: 'second', featured_image: '/second.jpg' } }] });
    await click(query('.blog-post-block-preview'));
    await input(field('Add post'), 'one'); await input(field('Add post'), 'two');
    expect(latest.content_blocks[0].posts.map((post: any) => post.id)).toEqual(['one', 'two']);
    await click(button('Move First post down')); expect(latest.content_blocks[0].posts.map((post: any) => post.id)).toEqual(['two', 'one']);
    await click(button('Move First post up')); expect(latest.content_blocks[0].posts.map((post: any) => post.id)).toEqual(['one', 'two']);
    await click(button('Remove First post')); expect(latest.content_blocks[0].posts.map((post: any) => post.id)).toEqual(['two']);
    expect(latest.content).toContain('/blog/second'); expect(latest.content).not.toContain('/blog/first');
  });
});
