import { describe, expect, it } from 'vitest';
import { imageGeometryAfterDrag } from './canvasImageEditing';

describe('crop position within a fixed frame', () => {
  const initial = { image_scale: 100, image_focus_x: 50, image_focus_y: 50 };
  const wide = { width: 300, height: 300, naturalWidth: 900, naturalHeight: 300 };

  it('reveals hidden source pixels at the same speed as the pointer', () => {
    expect(imageGeometryAfterDrag(initial, 150, 90, wide)).toEqual({
      image_scale: 100, image_focus_x: 25, image_focus_y: 50,
    });
  });

  it('handles a portrait source and retains the axis with no hidden pixels', () => {
    expect(imageGeometryAfterDrag(initial, 90, -150, {
      ...wide, naturalWidth: 300, naturalHeight: 900,
    })).toEqual({ image_scale: 100, image_focus_x: 50, image_focus_y: 75 });
  });

  it('includes zoom in the available crop travel on both axes', () => {
    expect(imageGeometryAfterDrag({ ...initial, image_scale: 200 }, 150, 30, wide))
      .toEqual({ image_scale: 200, image_focus_x: 40, image_focus_y: 40 });
  });

  it('stops at the source edges without exposing an empty frame', () => {
    expect(imageGeometryAfterDrag(initial, 3000, 0, wide).image_focus_x).toBe(0);
    expect(imageGeometryAfterDrag(initial, -3000, 0, wide).image_focus_x).toBe(100);
    expect(imageGeometryAfterDrag({ ...initial, image_focus_x: 0 }, 30, 0, wide).image_focus_x).toBe(0);
  });

  it('preserves fractional crop positions for smooth movement', () => {
    expect(imageGeometryAfterDrag(initial, -17, 0, wide).image_focus_x).toBe(52.83);
  });

  it('scales proportionally from every corner and cannot shrink below cover', () => {
    for (const [corner, dx, dy] of [
      ['se', 75, 75], ['nw', -75, -75], ['ne', 75, -75], ['sw', -75, 75],
    ] as const) {
      expect(imageGeometryAfterDrag(initial, dx, dy, wide, corner)).toEqual({
        ...initial, image_scale: 125,
      });
    }
    expect(imageGeometryAfterDrag(initial, -900, -900, wide, 'se').image_scale).toBe(100);
    expect(imageGeometryAfterDrag(initial, 9000, 9000, wide, 'se').image_scale).toBe(400);
  });

  it('does not invent crop geometry before the source image loads', () => {
    expect(imageGeometryAfterDrag(initial, 100, 0, { ...wide, naturalWidth: 0 })).toBe(initial);
  });
  it('positions contained and native-size sources using their actual travel', () => {
    expect(imageGeometryAfterDrag(initial, 0, 50, { ...wide, fit: 'contain' }).image_focus_y).toBe(75);
    expect(imageGeometryAfterDrag(initial, -150, 0, { ...wide, fit: 'auto' }).image_focus_x).toBe(75);
  });

});
