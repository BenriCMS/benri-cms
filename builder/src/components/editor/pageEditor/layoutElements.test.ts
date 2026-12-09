import { describe, expect, it } from 'vitest';

import {
  getPluginLayoutElements,
  movePluginElement,
  normalizeOrderWithPluginLayouts,
  removePluginLayoutElement,
  updatePluginLayoutElement,
} from './layoutElements';

describe('layoutElements', () => {
  const nativeKeys = ['heading', 'text:0', 'button:0'];

  it('filters malformed layouts and child keys', () => {
    expect(
      getPluginLayoutElements({
        layout_elements: [
          { id: 'row-1', type: 'row', children: ['heading', 42] },
          { id: 'bad', type: 'grid', children: [] },
          null,
        ],
      })
    ).toEqual([{ id: 'row-1', type: 'row', children: ['heading'] }]);
  });

  it('normalizes saved order, removes duplicates, and appends visible keys', () => {
    const data = {
      layout_elements: [
        { id: 'row-1', type: 'row', children: ['heading'] },
      ],
      element_order: ['button:0', 'button:0', 'missing', 'layout:row-1'],
    };

    expect(normalizeOrderWithPluginLayouts(data, nativeKeys)).toEqual([
      'button:0',
      'layout:row-1',
      'text:0',
    ]);
  });

  it('moves a native element into a layout without mutating input', () => {
    const data = {
      layout_elements: [{ id: 'row-1', type: 'row', children: ['heading'] }],
      element_order: ['layout:row-1', 'text:0', 'button:0'],
    };

    const result = movePluginElement(
      data,
      'button:0',
      'layout:row-1',
      nativeKeys
    );

    expect(result.layout_elements).toEqual([
      { id: 'row-1', type: 'row', children: ['heading', 'button:0'] },
    ]);
    expect(data.layout_elements[0].children).toEqual(['heading']);
  });

  it('restores a removed layout children at the layout position', () => {
    const data = {
      layout_elements: [
        { id: 'row-1', type: 'row', children: ['heading', 'text:0'] },
      ],
      element_order: ['button:0', 'layout:row-1'],
    };

    expect(
      removePluginLayoutElement(data, 'layout:row-1', nativeKeys)
        .element_order
    ).toEqual(['button:0', 'heading', 'text:0']);
  });

  it('updates footer row settings without losing its children', () => {
    const data = {
      layout_elements: [
        { id: 'row-1', type: 'row', children: ['heading', 'text:0'] },
      ],
    };

    expect(
      updatePluginLayoutElement(data, 'row-1', {
        columns: 3,
        justify: 'space-between',
      }).layout_elements
    ).toEqual([{
      id: 'row-1',
      type: 'row',
      children: ['heading', 'text:0'],
      columns: 3,
      justify: 'space-between',
    }]);
  });
});
