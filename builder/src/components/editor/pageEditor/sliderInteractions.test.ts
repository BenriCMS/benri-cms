import { describe, expect, it } from 'vitest';
import type { LayoutNode } from '../../../api/client';
import { reorderSliderElement, sliderBreadcrumbAction } from './sliderInteractions';

const block = (id: string): LayoutNode => ({ type: 'block', id, plugin: 'text-block', data: { value: id } });
const root = (): LayoutNode => ({
  type: 'container', id: 'root', style: {},
  flex: { display: 'flex', flexDirection: 'column', flexWrap: 'nowrap', justifyContent: 'flex-start', alignItems: 'stretch', gap: '0' },
  children: [{ type: 'block', id: 'slider', plugin: 'slider', data: {}, children: [block('a'), block('b'), block('c')] }],
});

describe('Slider editor interactions', () => {
  it('resolves Elements drag/drop in both directions and refreshes selected state', () => {
    const forward = reorderSliderElement(root(), 'slider', 'a', 2, 'a');
    expect(forward.root.children?.[0].children?.map((node) => node.id)).toEqual(['b', 'c', 'a']);
    expect(forward.selectedNode).toMatchObject({ id: 'a', data: { value: 'a' } });
    expect(forward.selectedNode).not.toBe(root().children?.[0].children?.[0]);

    const backward = reorderSliderElement(forward.root, 'slider', 'a', 0, 'a');
    expect(backward.root.children?.[0].children?.map((node) => node.id)).toEqual(['a', 'b', 'c']);
    expect(backward.selectedNode?.id).toBe('a');
  });

  it('maps Slider and Slide breadcrumbs to the documented editor destinations', () => {
    expect(sliderBreadcrumbAction('slider', 'slider')).toEqual({ selectedNodeId: 'slider', editorTarget: 'general' });
    expect(sliderBreadcrumbAction('slider', 'slide')).toEqual({ selectedNodeId: 'slider', editorTarget: 'slide' });
  });
});
