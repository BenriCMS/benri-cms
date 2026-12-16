// @vitest-environment happy-dom
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import BlogPostEditor, { createBlogBlock } from './BlogPostEditor';
import { mediaApi } from '../../api/client';

vi.mock('../../contexts/AdminPreferencesContext', () => ({
  useAdminPreferences: () => ({ preferences: { language: 'en' } }),
}));
vi.mock('../../contexts/ThemeContext', () => ({ useTheme: () => ({ themeColors: {} }) }));

let root: Root;
let container: HTMLDivElement;
let draft: Record<string, any>;
beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  vi.spyOn(mediaApi, 'list').mockResolvedValue([{ filename: 'Gallery image', url: '/gallery.jpg' }] as any);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});
async function click(element: Element) {
  await act(async () => element.dispatchEvent(new MouseEvent('click', { bubbles: true })));
}
function query(selector: string): HTMLElement {
  const element = document.querySelector<HTMLElement>(selector);
  expect(element, selector).not.toBeNull();
  return element!;
}

it('opens the actual media library from a gallery canvas placeholder and persists the selected image', async () => {
  function Harness() {
    const [data, setData] = useState<Record<string, any>>({
      title: 'Gallery article',
      content_blocks: [createBlogBlock('gallery', { id: 'gallery', images: [] })],
    });
    draft = data;
    return <BlogPostEditor item={null} data={data} isCreating onChange={setData} onSave={vi.fn()} onCancel={vi.fn()} onBack={vi.fn()} />;
  }
  await act(async () => root.render(<Harness />));
  await click(query('.blog-post-block-preview'));
  await click(query('.blog-gallery-placeholder'));
  expect(query('[role="dialog"]').textContent).toContain('Insert Media');
  expect(mediaApi.list).toHaveBeenCalledOnce();
  await click(query('.media-picker__item'));
  await click(query('.media-picker__confirm'));
  expect(document.querySelector('[role="dialog"]')).toBeNull();
  expect(draft.content_blocks[0].images).toEqual([{ url: '/gallery.jpg', alt: undefined }]);
  expect(draft.content).toContain('src="/gallery.jpg"');
  expect(query('.blog-post-inline-figure, .blog-gallery-editor').querySelector('img')?.getAttribute('src')).toBe('/gallery.jpg');
});
