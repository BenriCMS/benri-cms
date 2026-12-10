import { describe, expect, it } from 'vitest';
import english from '../../../../../themes/benri/templates/home-en.json';
import polish from '../../../../../themes/benri/templates/home-pl.json';
import type { LayoutNode, BlockNode } from '../../../api/client';
import { migrateBenriDeveloperSection } from './benriStarterMigration';

const authored: BlockNode = {
  type: 'block', id: 'benri-developers', plugin: 'text-block',
  data: { content: '<section class="benri-developers"><h2>My edited heading<br>Druga linia</h2><a href="/my-link">My link ↗</a></section>', align: 'left', line_height: 1.6 },
  style: { width: '100%' },
};

describe('Benri developer section HTML editor migration', () => {
  it('moves authored HTML verbatim to raw-html without rebuilding it from the starter', () => {
    const migrated = migrateBenriDeveloperSection(authored) as BlockNode;
    expect(migrated.plugin).toBe('raw-html');
    expect(migrated.data.content).toBe(authored.data.content);
    expect(migrated.data.align).toBe('left');
    expect(migrated.data.line_height).toBe(1.6);
    expect(migrated.data.html).toContain(authored.data.content);
    expect(migrated.data.html).toContain('text-block-content');
    expect(authored.plugin).toBe('text-block');
    expect(authored.data.content).toContain('My edited heading');
    expect(migrateBenriDeveloperSection(migrated)).toBe(migrated);
  });

  it('finds the existing section inside nested layouts while leaving other blocks intact', () => {
    const other = { ...authored, id: 'my-text' };
    const root: LayoutNode = { type: 'block', id: 'grid', plugin: 'content-grid', data: {}, children: [other, authored] };
    const migrated = migrateBenriDeveloperSection(root);
    expect(migrated.children?.[0]).toBe(other);
    expect((migrated.children?.[1] as BlockNode).plugin).toBe('raw-html');
    expect(root.children?.[1]).toBe(authored);
  });

  it('preserves empty or already flattened authored text rather than restoring stock copy', () => {
    for (const content of ['', '<p>User-edited text with lost layout</p>']) {
      const migrated = migrateBenriDeveloperSection({ ...authored, data: { content } }) as BlockNode;
      if (content) expect(migrated.data.html).toContain(content);
      else expect(migrated.data.html).toBe('');
    }
    const invalid = { ...authored, data: {} };
    expect(migrateBenriDeveloperSection(invalid)).toBe(invalid);
  });

  it('carries effective alignment, color, spacing and text decoration into rendered HTML', () => {
    const migrated = migrateBenriDeveloperSection({ ...authored, data: {
      ...authored.data, align: 'right', color: '#123456', line_height: 4,
      spacing_top: '20px', spacing_bottom: 'none', spacing_sides: 'md',
      text_decoration: ['bold', 'italic', 'underline'],
    } }) as BlockNode;
    expect(migrated.data.html).toContain('text-block--right');
    for (const style of ['text-align: right', 'color: #123456', 'line-height: 2',
      'padding: 20px var(--theme-spacing-md, 1rem) 0', 'font-weight: 700',
      'font-style: italic', 'text-decoration: underline']) {
      expect(migrated.data.html).toContain(style);
    }
    expect(migrated.data.html).toContain(authored.data.content);
    expect(migrated.style).toEqual(authored.style);
  });

  it('uses native Text Block spacing and line-height defaults for empty settings', () => {
    const migrated = migrateBenriDeveloperSection({ ...authored,
      data: { content: '<p>Copy</p>', spacing_top: '', spacing_bottom: '', spacing_sides: '', line_height: 0 } }) as BlockNode;
    expect(migrated.data.html).toContain('padding: var(--theme-spacing-lg, 1.5rem) 0 var(--theme-spacing-lg, 1.5rem)');
    expect(migrated.data.html).toContain('line-height: 1.5');
  });

  it('escapes presentation attributes without changing authored markup', () => {
    const migrated = migrateBenriDeveloperSection({ ...authored,
      data: { ...authored.data, color: '" onmouseover="alert(1)' } }) as BlockNode;
    expect(migrated.data.html).toContain('&quot; onmouseover=&quot;alert(1)');
    expect(migrated.data.html).not.toContain('color: " onmouseover');
    expect(migrated.data.html).toContain(authored.data.content);
  });

  for (const [language, template] of [['en', english], ['pl', polish]] as const) {
    it(`uses custom HTML for the ${language} starter without changing the two-column markup`, () => {
      const section = template.layout.root.children.find(child => child.id === 'benri-developers');
      expect(section?.plugin).toBe('raw-html');
      const data = section?.data as Record<string, unknown>;
      expect(data.html).toContain('class="benri-developers"');
      expect(data.html).toContain('class="benri-stack"');
      expect(data.html).toContain('class="benri-developer-links"');
      expect(data).not.toHaveProperty('content');
      const root = template.layout.root as unknown as LayoutNode;
      expect(migrateBenriDeveloperSection(root)).toBe(root);
    });
  }
});
