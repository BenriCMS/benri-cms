// @vitest-environment happy-dom
import { act, type ComponentProps, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import BlogPostEditor, { createBlogBlock } from './BlogPostEditor';
import LegacyEditor from '../BlogPostEditor';

const boundary = vi.hoisted(() => ({
  drop: undefined as ComponentProps<typeof import('@dnd-kit/core').DndContext>['onDragEnd'],
  language: 'en' as 'en' | 'pl',
}));
vi.mock('@dnd-kit/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@dnd-kit/core')>();
  return {
    ...actual,
    DndContext: (props: ComponentProps<typeof actual.DndContext>) => {
      boundary.drop = props.onDragEnd;
      return <actual.DndContext {...props} />;
    },
  };
});
vi.mock('../../contexts/AdminPreferencesContext', () => ({
  useAdminPreferences: () => ({ preferences: { language: boundary.language } }),
}));
vi.mock('../../contexts/ThemeContext', () => ({ useTheme: () => ({ themeColors: {} }) }));
vi.mock('../form/MediaPicker', () => ({
  default: ({ label, value, onChange, multiple }: any) => <label>{label}<input
    aria-label={label}
    value={Array.isArray(value) ? value.join(',') : value || ''}
    onChange={(event) => onChange(multiple ? event.target.value.split(',') : event.target.value)}
  /></label>,
}));

let root: Root;
let container: HTMLDivElement;
let draft: Record<string, any>;
const save = vi.fn();
const change = vi.fn();
beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  boundary.language = 'en';
  boundary.drop = undefined;
  save.mockReset();
  change.mockReset();
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

async function mount(Editor: typeof BlogPostEditor | typeof LegacyEditor, data: Record<string, any>, extras: Record<string, any> = {}) {
  function Harness() {
    const [value, setValue] = useState(data);
    draft = value;
    return <Editor item={null} data={value} isCreating onChange={(next) => {
      change(next);
      setValue(next);
    }} onSave={save} onCancel={vi.fn()} onBack={vi.fn()} {...extras} />;
  }
  await act(async () => root.render(<Harness />));
}
function query<T extends Element = HTMLElement>(selector: string): T {
  const element = container.querySelector<T>(selector);
  expect(element, selector).not.toBeNull();
  return element!;
}
async function click(element: Element) {
  await act(async () => element.dispatchEvent(new MouseEvent('click', { bubbles: true })));
}
async function input(element: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string) {
  const prototype = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : element instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(element, value);
  await act(async () => {
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
  });
}
async function key(target: EventTarget, name: string, modifiers: KeyboardEventInit = {}) {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...modifiers });
  await act(async () => target.dispatchEvent(event));
  return event;
}
async function drop(data: unknown, over: unknown) {
  await act(async () => boundary.drop!({ active: { id: 'library-item', data: { current: data } }, over: over ? { id: 'destination', data: { current: over } } : null } as never));
}
const existing = () => createBlogBlock('paragraph', { id: 'existing', text: 'Keep existing content' });

for (const [label, Editor] of [['current', BlogPostEditor], ['legacy', LegacyEditor]] as const) {
  describe(`${label} blog insertion and inline editing`, () => {
    it('inserts dragged blocks at the requested position and clamps out-of-range drop positions', async () => {
      await mount(Editor, { title: 'Unchanged', content_blocks: [existing()] });
      await drop({ kind: 'blog-block', blockType: 'heading' }, { kind: 'blog-drop-zone', index: -20 });
      expect(draft.content_blocks.map((block: any) => block.type)).toEqual(['heading', 'paragraph']);
      expect(draft.content_blocks[1].id).toBe('existing');
      await drop({ kind: 'blog-block', blockType: 'divider' }, { kind: 'blog-drop-zone', index: 200 });
      expect(draft.content_blocks.map((block: any) => block.type)).toEqual(['heading', 'paragraph', 'divider']);
      expect(draft.title).toBe('Unchanged');
      expect(draft.content).toContain('Keep existing content');
      expect(draft.content.endsWith('<hr>')).toBe(true);
    });

    it('adds a dragged template as adjacent blocks and selects its first block for editing', async () => {
      await mount(Editor, { content_blocks: [existing()] });
      await drop({ kind: 'blog-template', templateLabel: 'Article intro' }, { kind: 'blog-drop-zone', index: 1 });
      expect(draft.content_blocks.map((block: any) => block.type)).toEqual(['paragraph', 'heading', 'paragraph']);
      expect(draft.content_blocks[1].text).toBe('Why this topic matters');
      expect(query('.blog-post-block-preview--selected').textContent).toContain('Heading');
      expect(draft.content.indexOf('Keep existing content')).toBeLessThan(draft.content.indexOf('Why this topic matters'));
    });

    it('ignores cancelled drops, unrelated targets and unavailable library items', async () => {
      const data = { content_blocks: [existing()], authored: 'preserve' };
      await mount(Editor, data);
      for (const [drag, destination] of [
        [{ kind: 'blog-block', blockType: 'heading' }, null],
        [{ kind: 'blog-block', blockType: 'heading' }, { kind: 'other-target', index: 0 }],
        [undefined, { kind: 'blog-drop-zone', index: 0 }],
        [{ kind: 'blog-block', blockType: 'removed-plugin' }, { kind: 'blog-drop-zone', index: 0 }],
        [{ kind: 'blog-template', templateLabel: 'Removed template' }, { kind: 'blog-drop-zone', index: 0 }],
      ]) await drop(drag, destination);
      expect(change).not.toHaveBeenCalled();
      expect(draft).toEqual(data);
    });

    it('localizes a newly dropped block without changing saved authored text', async () => {
      boundary.language = 'pl';
      await mount(Editor, { content_blocks: [existing()] });
      await drop({ kind: 'blog-block', blockType: 'paragraph' }, { kind: 'blog-drop-zone', index: 1 });
      expect(draft.content_blocks[0].text).toBe('Keep existing content');
      expect(draft.content_blocks[1].text).toBe('Napisz tutaj swój akapit.');
      expect(draft.content).toContain('Keep existing content');
    });

    it('persists list text styling independently and resets it without removing list items', async () => {
      await mount(Editor, { content_blocks: [createBlogBlock('list', { items: ['First', 'Second'] })] });
      await click(query('.blog-post-block-preview'));
      await click(query('[aria-label="Bold"]'));
      await input(query<HTMLInputElement>('[aria-label="Text color"]'), '#112233');
      await input(query<HTMLInputElement>('[aria-label="Highlight color"]'), '#ffff00');
      expect(draft.content_blocks[0].textStyle).toEqual({ bold: true, color: '#112233', backgroundColor: '#ffff00' });
      expect(draft.content_blocks[0].style).toBe('bullet');
      await input(query<HTMLInputElement>('.blog-post-floating-size input'), '26');
      await input(query<HTMLInputElement>('.blog-post-floating-size input'), '');
      expect(draft.content_blocks[0].textStyle.fontSize).toBeUndefined();
      await click(query('.blog-post-floating-reset'));
      expect(draft.content_blocks[0].textStyle).toEqual({});
      expect(draft.content_blocks[0].items).toEqual(['First', 'Second']);
      expect(draft.content).toContain('<li>Second</li>');
    });

    it('keeps the inline CTA link open while focus stays inside the button editor and saves the link', async () => {
      await mount(Editor, { content_blocks: [createBlogBlock('cta')] });
      await click(query('.blog-post-block-preview'));
      const text = query<HTMLInputElement>('.blog-post-inline-cta .blog-post-inline-button');
      await act(async () => text.focus());
      const link = query<HTMLInputElement>('.blog-post-inline-button-link');
      await act(async () => link.focus());
      expect(container.querySelector('.blog-post-inline-button-link')).not.toBeNull();
      await input(link, '/next-step');
      expect(draft.content_blocks[0].buttonUrl).toBe('/next-step');
      expect(draft.content).toContain('href="/next-step"');
      await act(async () => query<HTMLInputElement>('[aria-label="Post title"]').focus());
      expect(container.querySelector('.blog-post-inline-button-link')).toBeNull();
      expect(draft.content_blocks[0].buttonUrl).toBe('/next-step');
    });
  });
}

describe('current blog keyboard and draft protections', () => {
  it('does not delete a block from its text field, an editable region or a dialog', async () => {
    await mount(BlogPostEditor, { content_blocks: [existing()] });
    await click(query('.blog-post-block-preview'));
    await key(query('textarea'), 'Backspace');
    const editable = document.createElement('div');
    editable.setAttribute('contenteditable', 'true');
    container.append(editable);
    const dialog = document.createElement('section');
    dialog.setAttribute('role', 'dialog');
    const dialogButton = document.createElement('button');
    dialog.append(dialogButton);
    container.append(dialog);
    await key(editable, 'Delete');
    await key(dialogButton, 'Delete');
    await key(document.body, 'ArrowDown');
    expect(change).not.toHaveBeenCalled();
    expect(draft.content_blocks).toHaveLength(1);
  });

  it('deletes only the selected block and continues to an empty canvas safely', async () => {
    await mount(BlogPostEditor, { content_blocks: [existing(), createBlogBlock('heading', { id: 'second', text: 'Second block' })] });
    await key(document.body, 'Delete');
    expect(change).not.toHaveBeenCalled();
    await click(query('.blog-post-block-preview'));
    expect((await key(document.body, 'Delete')).defaultPrevented).toBe(true);
    expect(draft.content_blocks.map((block: any) => block.id)).toEqual(['second']);
    await key(document.body, 'Backspace');
    expect(draft.content_blocks).toEqual([]);
    expect(draft.content).toBe('');
    expect(container.textContent).toContain('Start building your post');
    change.mockClear();
    await key(document.body, 'Delete');
    expect(change).not.toHaveBeenCalled();
  });

  it('ignores unrelated shortcuts and suppresses duplicate draft saves while a request is pending', async () => {
    let complete!: (result: boolean) => void;
    save.mockImplementationOnce(() => new Promise<boolean>((resolve) => { complete = resolve; }));
    await mount(BlogPostEditor, { title: 'Draft', status: 'draft' });
    await key(window, 's');
    await key(window, 'p', { ctrlKey: true });
    expect(save).not.toHaveBeenCalled();
    await key(window, 's', { ctrlKey: true });
    expect(save).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain('Saving…');
    await key(window, 'S', { metaKey: true });
    expect(save).toHaveBeenCalledTimes(1);
    await act(async () => complete(true));
    expect(query<HTMLButtonElement>('.blog-post-topbar-actions button:nth-child(2)').disabled).toBe(true);
    await input(query<HTMLInputElement>('[aria-label="Post title"]'), 'New changes');
    expect(query<HTMLButtonElement>('.blog-post-topbar-actions button:nth-child(2)').disabled).toBe(false);
  });

  it('recognizes an opened saved draft as unchanged and waits for an edit before saving', async () => {
    const data = { title: 'Saved', status: 'draft' };
    await mount(BlogPostEditor, data, { item: { id: 'saved', data } });
    await key(window, 's', { ctrlKey: true });
    expect(save).not.toHaveBeenCalled();
    await input(query<HTMLInputElement>('[aria-label="Post title"]'), 'Edited');
    await key(window, 's', { ctrlKey: true });
    expect(save).toHaveBeenCalledWith({ title: 'Edited', status: 'draft' }, { stayOpen: true });
  });
});

describe('current blog gallery and related-post persistence', () => {
  it('keeps existing gallery alt text when selecting images and clamps the gallery column count', async () => {
    await mount(BlogPostEditor, { content_blocks: [createBlogBlock('gallery', { images: [{ url: '/keep.jpg', alt: 'Authored alt' }, { url: '/remove.jpg', alt: 'Remove this' }] })] });
    await click(query('.blog-post-block-preview'));
    await input(query<HTMLInputElement>('[aria-label="Images"]'), '/new.jpg,/keep.jpg');
    expect(draft.content_blocks[0].images).toEqual([{ url: '/new.jpg', alt: undefined }, { url: '/keep.jpg', alt: 'Authored alt' }]);
    const columns = query<HTMLInputElement>('.blog-gallery-advanced input');
    await input(columns, '99');
    expect(draft.content_blocks[0].columns).toBe(6);
    await input(columns, '-2');
    expect(draft.content_blocks[0].columns).toBe(1);
    await input(columns, '');
    expect(draft.content_blocks[0].columns).toBe(3);
    await click(query('[value="masonry"]'));
    expect(draft.content_blocks[0].layout).toBe('masonry');
    expect(draft.content).toContain('blog-gallery--masonry');
    expect(draft.content).toContain('alt="Authored alt"');
    expect(draft.content).not.toContain('/remove.jpg');
  });

  it('reorders related posts by dragging and ignores a drop when nothing is being dragged', async () => {
    const posts = [{ id: 'one', title: 'First post', slug: 'first' }, { id: 'two', title: 'Second post', slug: 'second' }];
    await mount(BlogPostEditor, { content_blocks: [createBlogBlock('related_posts', { posts })] }, { availablePosts: posts.map(({ id, ...data }) => ({ id, data })) });
    await click(query('.blog-post-block-preview'));
    const row = () => [...container.querySelectorAll('.blog-related-post-option')];
    await act(async () => row()[1].dispatchEvent(new DragEvent('drop', { bubbles: true })));
    expect(change).not.toHaveBeenCalled();
    await act(async () => row()[0].dispatchEvent(new DragEvent('dragstart', { bubbles: true })));
    await act(async () => row()[1].dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true })));
    await act(async () => row()[1].dispatchEvent(new DragEvent('drop', { bubbles: true })));
    expect(draft.content_blocks[0].posts.map((post: any) => post.id)).toEqual(['two', 'one']);
    expect(draft.content.indexOf('/blog/second')).toBeLessThan(draft.content.indexOf('/blog/first'));
    await act(async () => row()[0].dispatchEvent(new DragEvent('dragend', { bubbles: true })));
    await input(query<HTMLInputElement>('.blog-related-posts-sidebar input'), 'More stories');
    expect(draft.content_blocks[0].title).toBe('More stories');
    expect(draft.content).toContain('More stories');
  });
});

for (const [label, Editor] of [['current', BlogPostEditor], ['legacy', LegacyEditor]] as const) {
  it(`${label} heading toolbar persists level and alignment while keeping text unchanged`, async () => {
    await mount(Editor, { content_blocks: [createBlogBlock('heading', { text: 'Authored heading', align: 'left', style: { backgroundColor: '#ffffff' } })] });
    await click(query('.blog-post-block-preview'));
    await input(query<HTMLSelectElement>('[aria-label="Heading size"]'), '4');
    await click(query('[aria-label="Align Center"]'));
    expect(draft.content_blocks[0].level).toBe(4);
    expect(draft.content_blocks[0].align).toBe('center');
    expect(draft.content).toContain('<h4 class="ql-align-center"');
    await click(query('[aria-label="Align Right"]'));
    await click(query('[aria-label="Align Left"]'));
    expect(draft.content_blocks[0].align).toBe('left');
    const toolbar = query('[role="toolbar"]');
    await act(async () => toolbar.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })));
    await click(toolbar);
    const title = query<HTMLInputElement>('.blog-post-inline-heading input');
    await click(title);
    await act(async () => title.focus());
    expect(draft.content_blocks[0].text).toBe('Authored heading');
    expect(container.querySelector('.blog-post-block-preview--selected')).not.toBeNull();
  });
}

describe('current blog scheduling and optional capabilities', () => {
  it('publishes a past date immediately and preserves the published status when clearing the date', async () => {
    await mount(BlogPostEditor, { title: 'Past publication', status: 'scheduled', published_at: 'invalid-date' });
    await click(query('[aria-label="Open scheduler"]'));
    const date = query<HTMLInputElement>('input[type="datetime-local"]');
    expect(date.value).toBe('');
    await input(date, '2001-01-02T03:04');
    expect(draft.status).toBe('published');
    const publishedAt = draft.published_at;
    await click(query('.blog-post-topbar-actions .ui-button--primary'));
    expect(save).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'published', published_at: publishedAt }), { stayOpen: false });
    await input(date, '');
    expect(draft.status).toBe('published');
    await input(query<HTMLSelectElement>('.blog-post-inspector select'), 'archived');
    expect(draft.status).toBe('archived');
  });

  it('keeps new author input intact when no author-creation capability is provided', async () => {
    await mount(BlogPostEditor, { content_blocks: [createBlogBlock('author_bio', { name: 'Existing author', bio: 'Keep biography' })] });
    await click(query('.blog-post-block-preview'));
    await click(query('.blog-author-add-button'));
    await input(query<HTMLInputElement>('.blog-author-quick-create input'), 'New author');
    await click(query('.blog-author-create-button'));
    expect(draft.content_blocks[0]).toMatchObject({ name: 'Existing author', bio: 'Keep biography' });
    expect(query<HTMLInputElement>('.blog-author-quick-create input').value).toBe('New author');
    expect(change).not.toHaveBeenCalled();
  });

  it('can select and clear a saved author without retaining stale profile data', async () => {
    await mount(BlogPostEditor, { content_blocks: [createBlogBlock('author_bio')] }, { availableAuthors: [{ id: 'alice', data: { name: 'Alice', bio: 'Biography', photo: '/alice.jpg', website: 'https://alice.test' } }] });
    await click(query('.blog-post-block-preview'));
    const authors = query<HTMLSelectElement>('.blog-block-settings-sidebar select');
    await input(authors, 'alice');
    expect(draft.content_blocks[0]).toMatchObject({ authorId: 'alice', name: 'Alice', bio: 'Biography', imageUrl: '/alice.jpg', website: 'https://alice.test' });
    await input(authors, '');
    expect(draft.content_blocks[0]).toMatchObject({ authorId: '', name: '', bio: '', imageUrl: '', website: '' });
    expect(draft.content).not.toContain('Alice');
  });

  it('ignores a related-post drag onto itself and never inserts an unavailable post', async () => {
    const posts = [{ id: 'one', title: 'First post', slug: 'first' }];
    await mount(BlogPostEditor, { content_blocks: [createBlogBlock('related_posts', { posts })] }, { availablePosts: posts.map(({ id, ...data }) => ({ id, data })) });
    await click(query('.blog-post-block-preview'));
    const row = query('.blog-related-post-option');
    await act(async () => row.dispatchEvent(new DragEvent('dragstart', { bubbles: true })));
    await act(async () => row.dispatchEvent(new DragEvent('drop', { bubbles: true })));
    await input(query<HTMLSelectElement>('.blog-related-posts-sidebar select'), 'unavailable');
    expect(change).not.toHaveBeenCalled();
    expect(draft.content_blocks[0].posts).toEqual(posts);
  });
});
