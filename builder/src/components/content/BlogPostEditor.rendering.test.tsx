import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import BlogPostEditor, { createBlogBlock, renderBlogBlocksToHtml } from './BlogPostEditor';
import LegacyEditor, { createBlogBlock as createLegacyBlock, renderBlogBlocksToHtml as renderLegacyBlocks } from '../BlogPostEditor';

vi.mock('../../contexts/AdminPreferencesContext', () => ({ useAdminPreferences: () => ({ preferences: { language: 'en' } }) }));
vi.mock('../../contexts/ThemeContext', () => ({ useTheme: () => ({ themeColors: {} }) }));
vi.mock('../form/MediaPicker', () => ({ default: () => null }));

for (const [label, Editor, create, render] of [
  ['current', BlogPostEditor, createBlogBlock, renderBlogBlocksToHtml],
  ['legacy', LegacyEditor, createLegacyBlock, renderLegacyBlocks],
] as const) {
  describe(`${label} blog rendering`, () => {
    const types = ['paragraph', 'heading', 'list', 'quote', 'code', 'image', 'gallery', 'embed', 'media_text', 'button', 'divider', 'spacer', 'columns', 'toc', 'author_bio', 'related_posts', 'cta', 'rich_text'] as const;
    it('renders every supported saved block in order without changing its data', () => {
      const blocks = types.map((type) => create(type));
      const original = JSON.stringify(blocks);
      const html = render(blocks as never);
      expect(html).toContain('<p class="">Write your paragraph here.</p>');
      expect(html).toContain('<h2 class="">Section heading</h2>');
      expect(html).toContain('<pre><code>const example = true;</code></pre>');
      expect(html.indexOf('Section heading')).toBeLessThan(html.indexOf('const example'));
      expect(html).toContain('blog-columns');
      expect(html).toContain('blog-author-bio');
      expect(html).toContain('<hr>');
      expect(JSON.stringify(blocks)).toBe(original);
    });
    it('escapes authored text and attributes while preserving explicitly authored rich HTML', () => {
      const html = render([
        create('paragraph', { text: '<script>"&\'</script>', align: 'center', style: { bold: true, italic: true, underline: true, strikethrough: true, fontSize: 24, color: '#123456', backgroundColor: '#ffffff' } }),
        create('image', { url: '/photo?title="unsafe"', alt: '<photo>', caption: '<caption>' }),
        create('rich_text', { html: '<strong>Authored HTML</strong>' }),
      ] as never);
      expect(html).not.toContain('<script>');
      expect(html).toContain('&lt;script&gt;');
      expect(html).toContain('&amp;');
      expect(html).toContain('&quot;unsafe&quot;');
      expect(html).toContain('font-weight: 700');
      expect(html).toContain('font-style: italic');
      expect(html).toContain('<strong>Authored HTML</strong>');
    });
    it.each([
      ['https://youtu.be/AbC_123', 'https://www.youtube-nocookie.com/embed/AbC_123'],
      ['https://www.youtube.com/watch?v=AbC_123', 'https://www.youtube-nocookie.com/embed/AbC_123'],
      ['https://www.youtube.com/embed/AbC_123', 'https://www.youtube-nocookie.com/embed/AbC_123'],
    ])('converts the supported YouTube URL %s into a private lazy embed', (url, expected) => {
      const html = render([create('embed', { url })] as never);
      expect(html).toContain(expected);
      expect(html).toContain('loading="lazy"');
    });
    it.each(['', 'https://example.com/video', 'https://youtube.com/invalid'])('shows a placeholder for an unsupported or incomplete embed %s', (url) => {
      const html = render([create('embed', { url })] as never);
      expect(html).toContain('blog-embed-placeholder');
      expect(html).not.toContain('<iframe');
    });
    it('handles list styles, citation, optional images, author fallback and spacer limits', () => {
      const html = render([
        create('list', { style: 'numbered', items: ['One', '', '<Two>'] }),
        create('list', { style: 'check', items: ['Done'] }),
        create('quote', { text: 'Quote', citation: '<Author>', variant: 'pull' }),
        create('gallery', { images: [{ url: '/first.png', alt: 'First' }, { url: '/second.png' }] }),
        create('media_text', { imageUrl: '/media.png', imageSide: 'right', heading: '<Heading>', text: '<Text>' }),
        create('author_bio', { name: '', imageUrl: '/avatar.png' }),
        create('spacer', { height: 999 }), create('spacer', { height: 1 }),
        create('cta', { heading: 'CTA', text: 'Description', buttonText: '' }),
      ] as never, { author: 'Post author' });
      expect(html).toContain('<ol><li>One</li><li>&lt;Two&gt;</li></ol>');
      expect(html).toContain('data-list="unchecked"');
      expect(html).toContain('<cite>&lt;Author&gt;</cite>');
      expect(html).toContain('blog-media-text--right');
      expect(html).toContain('Post author');
      expect(html).toContain('height:240px');
      expect(html).toContain('height:16px');
      expect(html).not.toContain('<li></li>');
    });
    it.each([
      { content_blocks: [{ id: 'one', type: 'paragraph', text: 'Saved paragraph' }, null, 2] },
      { content_blocks: JSON.stringify([{ id: 'one', type: 'paragraph', text: 'Saved paragraph' }]) },
      { content_blocks: 'invalid JSON', content: '<p>Saved paragraph</p>' },
      { content_blocks: 'null', content: '<p>Saved paragraph</p>' },
    ])('opens structured and legacy saved content without losing it', (data) => {
      const html = renderToStaticMarkup(<Editor item={null} data={data} isCreating onChange={vi.fn()} onSave={vi.fn()} onCancel={vi.fn()} onBack={vi.fn()} />);
      expect(html).toContain('Saved paragraph');
      expect(html).not.toContain('Start building your post');
    });
    it('renders validation messages and an empty editing state', () => {
      const html = renderToStaticMarkup(<Editor item={null} data={{}} isCreating error="Unable to save" validationErrors={{ title: 'Title is required' }} onChange={vi.fn()} onSave={vi.fn()} onCancel={vi.fn()} onBack={vi.fn()} />);
      expect(html).toContain('Unable to save');
      expect(html).toContain('Title is required');
      expect(html).toContain('Start building your post');
    });
  });
}
