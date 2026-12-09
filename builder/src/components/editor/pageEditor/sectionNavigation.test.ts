import { describe, expect, it } from 'vitest';
import type { LayoutNode } from '../../../api/client';
import { collectSectionTargets, sectionFragment } from './sectionNavigation';

const block = (id: string, plugin = 'hero', data = {}): LayoutNode => ({
  type: 'block', id, plugin, data,
});

describe('one-page section navigation', () => {
  it('uses stable encoded IDs without renaming layout nodes', () => {
    expect(sectionFragment('About us #1/PL')).toBe('#About%20us%20%231%2FPL');
  });

  it('includes nested sections in document order and excludes shared site elements', () => {
    const root: LayoutNode = {
      type: 'container', id: 'root', flex: {} as any,
      children: [
        block('nav', 'nav-bar'),
        block('hero', 'hero', { title: '<em>Welcome</em>' }),
        { ...block('grid', 'content-grid'), children: [block('child', 'card', { title: 'Details' })] },
        block('footer', 'footer'),
      ],
    };
    const original = JSON.stringify(root);
    expect(collectSectionTargets(root, '/en')).toEqual([
      { id: 'root', label: 'root', url: '/en#root' },
      { id: 'hero', label: 'Welcome', url: '/en#hero' },
      { id: 'grid', label: 'grid', url: '/en#grid' },
      { id: 'child', label: 'Details', url: '/en#child' },
    ]);
    expect(JSON.stringify(root)).toBe(original);
    expect(collectSectionTargets(JSON.parse(original), '/en')).toEqual(collectSectionTargets(root, '/en'));
  });

  it('keeps global links attached to the originating page and leaves missing data empty', () => {
    expect(collectSectionTargets(block('contact'), '/services')[0].url).toBe('/services#contact');
    expect(collectSectionTargets(undefined, '/')).toEqual([]);
    expect(collectSectionTargets(block('hero'), '//other.example')).toEqual([]);
    expect(collectSectionTargets(block('hero'), '')).toEqual([]);
  });
});
