import { describe, expect, it } from 'vitest';
import { moveFaqItem } from './faqUtils';

describe('FAQ item helpers', () => {
  it('moves an item without mutating the source array', () => {
    const source = ['First', 'Second', 'Third'];
    expect(moveFaqItem(source, 0, 2)).toEqual(['Second', 'Third', 'First']);
    expect(source).toEqual(['First', 'Second', 'Third']);
  });

  it('returns the original array for invalid moves', () => {
    const source = ['First'];
    expect(moveFaqItem(source, -1, 0)).toBe(source);
    expect(moveFaqItem(source, 0, 4)).toBe(source);
    expect(moveFaqItem(source, 0, 0)).toBe(source);
  });
});
