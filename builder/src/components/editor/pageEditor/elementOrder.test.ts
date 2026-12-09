import { describe, expect, it } from 'vitest';
import { getDefaultCardElementOrder, hasCardImageArea } from './cardUtils';
import { getFooterElementOrder } from './footerOrder';

describe('visual plugin sidebar order', () => {
  it('places a newly enabled footer separator where the page renders it', () => {
    expect(
      getFooterElementOrder({
        logo_text: 'Brand',
        copyright_text: 'Copyright',
        divider_enabled: true,
        element_order: ['legal', 'brand'],
      })
    ).toEqual(['separator', 'legal', 'brand']);
  });

  it('keeps explicitly saved footer order and legacy brand keys', () => {
    expect(
      getFooterElementOrder({
        logo_text: 'Brand',
        copyright_text: 'Copyright',
        divider_enabled: true,
        element_order: ['legal', 'separator', 'branding'],
      })
    ).toEqual(['legal', 'separator', 'brand']);
  });

  it('omits footer social when the page has no social links', () => {
    expect(
      getFooterElementOrder({
        social_enabled: true,
        social_links: [],
        copyright_text: 'Copyright',
        element_order: ['social', 'legal'],
      })
    ).toEqual(['legal']);
  });

  it('keeps a separator inside its saved footer layout', () => {
    expect(
      getFooterElementOrder({
        divider_enabled: true,
        copyright_text: 'Copyright',
        layout_elements: [{ id: 'row-1', type: 'row', children: ['separator'] }],
        element_order: ['legal', 'layout:row-1'],
      })
    ).toEqual(['legal', 'layout:row-1']);
  });

  it('keeps a visible card image in the same order as the page', () => {
    expect(
      getDefaultCardElementOrder({
        image: 'image.jpg',
        image_position: 'bottom',
        title: 'Heading',
      })
    ).toEqual(['heading', 'image']);
  });

  it('lists the image area created by a badge without an image file', () => {
    const data = { badges: [{ area: 'image', text: 'Badge' }] };
    expect(hasCardImageArea(data)).toBe(true);
    expect(getDefaultCardElementOrder(data)).toEqual(['image', 'badge:0']);
  });
});
