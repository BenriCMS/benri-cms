const SPACING_PIXELS: Record<string, number> = {
  none: 0, xs: 4, sm: 8, md: 16, lg: 24, xl: 32, '2xl': 48, '3xl': 64,
};

export function sliderSpacingPixels(value: unknown, fallback: number): number {
  if (typeof value === 'number') return Math.max(0, Math.min(128, value));
  if (typeof value !== 'string' || !value) return fallback;
  if (value in SPACING_PIXELS) return SPACING_PIXELS[value];
  const amount = Number.parseFloat(value);
  if (!Number.isFinite(amount)) return fallback;
  return Math.max(0, Math.min(128, value.endsWith('rem') ? amount * 16 : amount));
}

export function sliderCanvasWidth(visibleSlides: unknown, gapPixels: number): string {
  const count = Math.max(1, Math.min(6, Number(visibleSlides) || 1));
  if (count === 1) return '100%';
  return `calc((100% - ${(count - 1) * gapPixels}px) / ${count})`;
}

export function sliderPresetVisibleSlides(preset: unknown, configured: unknown): number {
  if (preset === 'classic') return 1;
  if (preset === 'filmstrip') return 2;
  if (preset === 'cards') return 3;
  return Math.max(1, Math.min(6, Number(configured) || 1));
}

export function sliderHeightPixels(value: unknown): number {
  if (typeof value === 'number') return Math.max(160, Math.min(800, value));
  if (value === 'compact') return 288;
  if (value === 'large') return 608;
  if (value === 'viewport') return 720;
  return 450;
}

export function sliderRadiusPixels(value: unknown): number {
  if (typeof value === 'number') return Math.max(0, Math.min(64, value));
  if (value === 'none') return 0;
  if (value === 'sm') return 6;
  if (value === 'md') return 10;
  if (value === 'xl') return 24;
  return 16;
}
