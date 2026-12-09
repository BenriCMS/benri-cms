import { describe, expect, it } from 'vitest';
import { clampDefaultTab, moveTabItem, removeTabItem } from './tabsUtils';

describe('tabsUtils', () => {
  it('clamps the default tab to a valid item', () => {
    expect(clampDefaultTab(9, 3)).toBe(2);
    expect(clampDefaultTab(-2, 3)).toBe(0);
    expect(clampDefaultTab('invalid', 3)).toBe(0);
    expect(clampDefaultTab(1, 0)).toBe(0);
  });

  it('moves items without changing which item is the default', () => {
    const items = [{ label: 'One' }, { label: 'Two' }, { label: 'Three' }];
    const result = moveTabItem(items, 1, 1, 0);

    expect(result.items.map((item) => item.label)).toEqual(['Two', 'One', 'Three']);
    expect(result.defaultTab).toBe(0);
    expect(items.map((item) => item.label)).toEqual(['One', 'Two', 'Three']);
  });

  it('returns the same collection for an invalid move', () => {
    const items = ['One', 'Two'];
    const result = moveTabItem(items, 1, -1, 0);

    expect(result.items).toBe(items);
    expect(result.defaultTab).toBe(1);
  });

  it('adjusts the default when a preceding item is removed', () => {
    const items = ['One', 'Two', 'Three'];
    expect(removeTabItem(items, 2, 0)).toEqual({
      items: ['Two', 'Three'],
      defaultTab: 1,
    });
  });

  it('selects the nearest remaining item when the default is removed', () => {
    expect(removeTabItem(['One', 'Two', 'Three'], 1, 1)).toEqual({
      items: ['One', 'Three'],
      defaultTab: 1,
    });
    expect(removeTabItem(['Only'], 0, 0)).toEqual({ items: [], defaultTab: 0 });
  });
});
