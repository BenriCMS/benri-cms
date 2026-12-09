import { describe, expect, it } from 'vitest';
import { sliderCanvasWidth, sliderHeightPixels, sliderPresetVisibleSlides, sliderRadiusPixels, sliderSpacingPixels } from './sliderLayout';

describe('slider canvas layout', () => {
  it('includes the configured gap when calculating visible slide widths', () => {
    expect(sliderCanvasWidth(1, 24)).toBe('100%');
    expect(sliderCanvasWidth(2, 24)).toBe('calc((100% - 24px) / 2)');
    expect(sliderCanvasWidth(6, 8)).toBe('calc((100% - 40px) / 6)');
  });

  it('clamps visible count, spacing, height, and radius', () => {
    expect(sliderCanvasWidth(20, 16)).toBe('calc((100% - 80px) / 6)');
    expect(sliderSpacingPixels('2rem', 0)).toBe(32);
    expect(sliderSpacingPixels(999, 0)).toBe(128);
    expect(sliderHeightPixels(20)).toBe(160);
    expect(sliderHeightPixels('viewport')).toBe(720);
    expect(sliderRadiusPixels(100)).toBe(64);
  });

  it('enforces preset counts and only honors the configured count for Custom', () => {
    expect(sliderPresetVisibleSlides('classic', 6)).toBe(1);
    expect(sliderPresetVisibleSlides('filmstrip', 6)).toBe(2);
    expect(sliderPresetVisibleSlides('cards', 1)).toBe(3);
    expect(sliderPresetVisibleSlides('custom', 6)).toBe(6);
  });
});
