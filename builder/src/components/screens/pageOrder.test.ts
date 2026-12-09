import { describe, expect, it } from 'vitest';
import { applyPageOrder, movePage } from './pageOrder';

const pages = [{ id: 'home' }, { id: 'about' }, { id: 'contact' }];

describe('personal page ordering', () => {
  it('restores saved order and appends new pages while ignoring deleted pages', () => {
    expect(applyPageOrder(pages, ['deleted', 'contact', 'home'])).toEqual([
      pages[2], pages[0], pages[1],
    ]);
    expect(pages.map((page) => page.id)).toEqual(['home', 'about', 'contact']);
  });

  it('moves pages to the top or either adjacent position without losing pages', () => {
    expect(movePage(pages, 2, 0)).toEqual([pages[2], pages[0], pages[1]]);
    expect(movePage(pages, 1, 0)).toEqual([pages[1], pages[0], pages[2]]);
    expect(movePage(pages, 1, 2)).toEqual([pages[0], pages[2], pages[1]]);
    expect(movePage(pages, 0, -1)).toBe(pages);
  });
});
