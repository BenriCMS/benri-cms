import { describe, expect, it } from 'vitest';

import { getCtaSplitPositionFromOrder } from './ctaSectionLayout';

describe('CTA split media ordering', () => {
  it('places media on the left when it is moved before the text', () => {
    expect(
      getCtaSplitPositionFromOrder(
        ['image', 'headline', 'description', 'button:0'],
        'image'
      )
    ).toBe('left');
  });

  it('places media on the right when text remains first', () => {
    expect(
      getCtaSplitPositionFromOrder(
        ['headline', 'description', 'image'],
        'image'
      )
    ).toBe('right');
  });
});
