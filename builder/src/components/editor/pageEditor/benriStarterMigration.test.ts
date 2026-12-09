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
    expect(migrated).toEqual({ ...authored, plugin: 'raw-html', data: { align: 'left', line_height: 1.6, html: authored.data.content } });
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
      expect(migrated.data.html).toBe(content);
    }
    const invalid = { ...authored, data: {} };
    expect(migrateBenriDeveloperSection(invalid)).toBe(invalid);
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
