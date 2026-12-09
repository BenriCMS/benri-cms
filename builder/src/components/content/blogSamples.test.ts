import blogCoreSource from '../../../../plugins/blog-core/src/lib.rs?raw';
import legacyShowcaseHtml from './blogShowcaseLegacy.html?raw';
import { describe, expect, it, vi } from 'vitest';

// CollectionEditor imports the browser-only rich text form; these tests exercise
// only sample creation and deliberately do not mount that form.
vi.mock('../form/DynamicForm', () => ({ default: () => null }));

import { createBlogBlock, renderBlogBlocksToHtml } from './BlogPostEditor';
import { createBlogBlock as createLegacyBlogBlock } from '../BlogPostEditor';
import {
  BLOG_SHOWCASE_POST,
  createBlogShowcasePost,
  isPristineBlogShowcase,
  localizePristineBlogShowcase,
} from './CollectionEditor';
import { localizeBuiltInPageTemplate } from '../screens/PageList';

for (const [label, create] of [
  ['current editor', createBlogBlock],
  ['legacy editor', createLegacyBlogBlock],
] as const) {
  describe(`${label} starter blocks`, () => {
    it('seeds Polish defaults without translating explicit authored overrides', () => {
      expect(create('paragraph', {}, 'pl').text).toBe(
        'Napisz tutaj swój akapit.'
      );
      expect(create('paragraph', {}, 'en').text).toBe(
        'Write your paragraph here.'
      );
      expect(create('heading', { text: 'Section heading' }, 'pl').text).toBe(
        'Section heading'
      );
      expect(create('list', {}, 'pl').items).toEqual([
        'Pierwszy element',
        'Drugi element',
        'Trzeci element',
      ]);
      expect(create('code', {}, 'pl').code).toBe('const example = true;');
    });

    it('preserves the chosen language and saved authored content during rendering', () => {
      const polish = create('button', { url: '/read-more' }, 'pl');
      const before = JSON.stringify(polish);
      const english = create('button', {}, 'en');
      expect(english.text).toBe('Read more');
      expect(polish.text).toBe('Czytaj dalej');
      expect(JSON.stringify(polish)).toBe(before);
      expect(renderBlogBlocksToHtml([polish])).toContain('Czytaj dalej');
    });
  });
}

describe('showcase article seeding', () => {
  it('creates translated content and rendered HTML while preserving the original example and technical values', () => {
    const before = structuredClone(BLOG_SHOWCASE_POST);
    const polish = createBlogShowcasePost('pl');
    expect(polish.title).toBe('Co możesz stworzyć w edytorze bloga');
    expect(polish.content).toContain('Twórz treść z bloków');
    expect(polish.content).not.toContain('Shape your story with blocks');
    expect(polish.slug).toBe(BLOG_SHOWCASE_POST.slug);
    expect(polish.featured_image).toBe(BLOG_SHOWCASE_POST.featured_image);
    expect(polish.status).toBe('published');
    expect(
      polish.content_blocks.find((block) => block.type === 'code')
    ).toEqual(
      BLOG_SHOWCASE_POST.content_blocks.find((block) => block.type === 'code')
    );
    expect(BLOG_SHOWCASE_POST).toEqual(before);
    expect(createBlogShowcasePost('en')).toEqual(BLOG_SHOWCASE_POST);
  });
});

describe('page starter templates', () => {
  it('translates the built-in clone and preserves IDs, paths and source layout', () => {
    const original = {
      id: 'landing',
      name: 'CMS Landing Page',
      layout: {
        title: 'Modern CMS - Build Amazing Websites',
        root: {
          id: 'root',
          type: 'container' as const,
          flex: {
            display: 'flex' as const,
            flexDirection: 'column' as const,
            flexWrap: 'nowrap' as const,
            justifyContent: 'flex-start' as const,
            alignItems: 'stretch' as const,
          },
          children: [
            {
              id: 'intro',
              type: 'block' as const,
              plugin: 'button',
              data: { text: 'Read more', url: '/read-more' },
            },
          ],
        },
      },
    };
    const before = structuredClone(original);
    const polish = localizeBuiltInPageTemplate(original, 'pl');
    expect(polish.name).toBe('Strona główna CMS');
    expect(polish.layout.root.children[0].data.text).toBe('Czytaj dalej');
    expect(polish.layout.root.children[0].data.url).toBe('/read-more');
    expect(polish.layout.root.children[0].plugin).toBe('button');
    expect(original).toEqual(before);
    expect(localizeBuiltInPageTemplate(original, 'en')).toEqual(before);
  });

  it('leaves custom templates untouched even if their wording matches a known sample', () => {
    const custom = {
      id: 'landing',
      name: 'My landing page',
      layout: { title: 'Section heading' },
    };
    expect(localizeBuiltInPageTemplate(custom, 'pl')).toEqual(custom);
  });
});

describe('pristine server-seeded showcase display', () => {
  it('tracks the exact Rust seed HTML and structured blocks', () => {
    const source = blogCoreSource;
    const content = source.match(
      /const SHOWCASE_POST_CONTENT: &str = r##"([\s\S]*?)"##;/
    )?.[1];
    const blocks = source.match(
      /const SHOWCASE_POST_BLOCKS: &str = r##"([\s\S]*?)"##;/
    )?.[1];
    expect(content).toBe(legacyShowcaseHtml);
    expect(JSON.parse(blocks!)).toEqual(BLOG_SHOWCASE_POST.content_blocks);
  });

  it('projects only a pristine legacy sample, keeps metadata and never mutates the API record', () => {
    const item = {
      id: 'server-row',
      data: {
        ...structuredClone(BLOG_SHOWCASE_POST),
        content: legacyShowcaseHtml,
        created_at: '2026-01-01',
        updated_at: '2026-02-01',
      },
    };
    const original = structuredClone(item);
    const polish = localizePristineBlogShowcase(item, 'pl');
    expect(isPristineBlogShowcase(item.data)).toBe(true);
    expect(polish.data.title).toBe('Co możesz stworzyć w edytorze bloga');
    expect(polish.data.content).toContain('Twórz treść z bloków');
    expect(polish.data.updated_at).toBe(item.data.updated_at);
    expect(item).toEqual(original);
    expect(localizePristineBlogShowcase(item, 'en')).toBe(item);
    // An opened editor keeps its projected draft; switching locale doesn't retranslate it.
    expect(localizePristineBlogShowcase(polish, 'en')).toBe(polish);
  });

  it('recognizes the unchanged seed with PostgreSQL schema defaults applied', () => {
    const schema = JSON.parse(
      blogCoreSource.match(
        /const BLOG_POSTS_SCHEMA: &str = r#"([\s\S]*?)"#;/
      )![1]
    );
    const defaults = Object.fromEntries(
      schema.columns
        .filter((column: any) => 'default' in column)
        .map((column: any) => [column.name, column.default])
    );
    const data = {
      ...defaults,
      ...structuredClone(BLOG_SHOWCASE_POST),
      content: legacyShowcaseHtml,
    };
    expect(isPristineBlogShowcase(data)).toBe(true);
  });

  it('recognizes serialized structured blocks without changing their source record', () => {
    const data = {
      ...BLOG_SHOWCASE_POST,
      content_blocks: JSON.stringify(BLOG_SHOWCASE_POST.content_blocks),
    };
    expect(isPristineBlogShowcase(data)).toBe(true);
  });

  it('preserves any authored change, including HTML-only, code and SEO edits', () => {
    const baseline = structuredClone(BLOG_SHOWCASE_POST);
    const changedBlocks = structuredClone(baseline.content_blocks);
    changedBlocks[0] = {
      ...changedBlocks[0],
      text: 'My edited introduction',
    } as (typeof changedBlocks)[number];
    const changedCode = structuredClone(baseline.content_blocks);
    const code = changedCode.find((block) => block.type === 'code');
    if (code?.type === 'code') code.code = 'console.log("My change");';
    for (const changes of [
      { title: 'My post' },
      { excerpt: 'My excerpt' },
      { author: 'My name' },
      { tags: 'My tags' },
      { reading_time: 12 },
      { status: 'draft' },
      { featured_image: '/my-image.png' },
      { content_blocks: changedBlocks },
      { content_blocks: changedCode },
      { content_blocks: 'invalid JSON' },
      { content: baseline.content + '<p>My HTML-only change</p>' },
      { seo_title: 'My search title' },
      { seo_index: false },
      { seo_follow: false },
      { include_in_sitemap: false },
    ]) {
      const item = { id: 'edited', data: { ...baseline, ...changes } };
      expect(isPristineBlogShowcase(item.data)).toBe(false);
      expect(localizePristineBlogShowcase(item, 'pl')).toBe(item);
    }
  });
});
