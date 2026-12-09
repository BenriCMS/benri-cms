import { describe, expect, it } from 'vitest';
import type { LayoutNode } from '../../../api/client';
import {
  getSliderChildBreadcrumb,
  migrateSliderData,
  migrateSliderNodes,
  moveLayoutNode,
  SLIDER_DATA_VERSION,
} from './layoutTree';

const block = (id: string, plugin = 'image-block'): LayoutNode => ({
  type: 'block', id, plugin, data: {},
});

const tree = (): LayoutNode => ({
  type: 'container',
  id: 'root',
  flex: {
    display: 'flex', flexDirection: 'column', flexWrap: 'nowrap',
    justifyContent: 'flex-start', alignItems: 'stretch', gap: '0',
  },
  style: {},
  children: [
    { type: 'block', id: 'slider', plugin: 'slider', data: {}, children: [block('a'), block('b', 'text-block'), block('c', 'card')] },
    { type: 'block', id: 'grid', plugin: 'content-grid', data: {}, children: [] },
  ],
});

describe('nested layout tree operations', () => {
  it('reorders slider children in both directions without mutating input', () => {
    const original = tree();
    const movedForward = moveLayoutNode(original, 'a', 'slider', 2);
    expect(movedForward.children?.[0].children?.map((child) => child.id)).toEqual(['b', 'c', 'a']);
    expect(original.children?.[0].children?.map((child) => child.id)).toEqual(['a', 'b', 'c']);

    const movedBack = moveLayoutNode(movedForward, 'a', 'slider', 0);
    expect(movedBack.children?.[0].children?.map((child) => child.id)).toEqual(['a', 'b', 'c']);
  });

  it('moves an element between supported nested layout parents', () => {
    const moved = moveLayoutNode(tree(), 'b', 'grid', 0);
    expect(moved.children?.[0].children?.map((child) => child.id)).toEqual(['a', 'c']);
    expect(moved.children?.[1].children?.map((child) => child.id)).toEqual(['b']);
  });

  it('preserves reordered children through layout serialization', () => {
    const moved = moveLayoutNode(tree(), 'c', 'slider', 0);
    const reloaded = JSON.parse(JSON.stringify(moved)) as LayoutNode;
    expect(reloaded.children?.[0].children?.map((child) => child.id)).toEqual([
      'c', 'a', 'b',
    ]);
  });

  it('derives slider breadcrumb context for a direct slide element', () => {
    expect(getSliderChildBreadcrumb(tree(), 'b')).toEqual({
      sliderId: 'slider', labels: ['Slider', 'Slide'],
    });
    expect(getSliderChildBreadcrumb(tree(), 'grid')).toBeNull();
  });

  it('migrates legacy slider spacing, heights, preset, and slide data once', () => {
    const legacy = {
      padding: 24,
      padding_top: 'lg',
      height: 'compact',
      preset: 'showcase',
      slides: [{ title: 'Unsupported legacy slide' }],
    };
    const migrated = migrateSliderData(legacy);

    expect(migrated).toMatchObject({
      _slider_data_version: SLIDER_DATA_VERSION,
      padding_horizontal: '24px',
      padding_top: 'lg',
      padding_bottom: '24px',
      height: 288,
      preset: 'classic',
    });
    expect(migrated).not.toHaveProperty('padding');
    expect(migrated).not.toHaveProperty('slides');
    expect(migrateSliderData(migrated)).toBe(migrated);
  });

  it('migrates slider nodes recursively without changing other block data', () => {
    const original = tree();
    const slider = original.children?.[0];
    if (slider?.type === 'block') slider.data = { height: 'viewport' };

    const migrated = migrateSliderNodes(original);
    expect(migrated.children?.[0]).toMatchObject({
      type: 'block',
      data: { height: 720, _slider_data_version: SLIDER_DATA_VERSION },
    });
    expect(migrated.children?.[1]).toEqual(original.children?.[1]);
  });
});
