import { describe, expect, it } from 'vitest';
import { pixelsToSpacing, valueToPixels } from './SpacingControl';

describe('SpacingControl value conversion', () => {
  it('accepts numeric values without treating them as CSS strings', () => {
    expect(valueToPixels(10)).toBe(10);
    expect(valueToPixels(0)).toBe(0);
  });

  it('continues to convert spacing tokens and CSS lengths', () => {
    expect(valueToPixels('lg')).toBe(24);
    expect(valueToPixels('2rem')).toBe(32);
    expect(valueToPixels('18px')).toBe(18);
  });

  it('preserves each pixel when saving spacing from the slider', () => {
    expect(pixelsToSpacing(17)).toBe('17px');
    expect(valueToPixels(pixelsToSpacing(17))).toBe(17);
  });
});
