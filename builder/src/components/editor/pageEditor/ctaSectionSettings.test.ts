import { describe, expect, it } from 'vitest';

import {
  CONTENT_GRID_ADVANCED_FIELDS,
  CONTENT_GRID_LAYOUT_FIELDS,
  CTA_SECTION_ADVANCED_FIELDS,
  CTA_SECTION_BASIC_FIELDS,
  CTA_SECTION_IMAGE_FIELDS,
  HERO_ADVANCED_FIELDS,
  HERO_BASIC_FIELDS,
} from './fieldSets';

describe('CTA Section general settings', () => {
  it('keeps layout and every background control in Basics', () => {
    expect(CTA_SECTION_BASIC_FIELDS).toEqual([
      'layout',
      'background_type',
      'background_color',
      'background_gradient',
      'background_image',
      'background_focus_x',
      'background_focus_y',
      'background_overlay',
      'background_overlay_opacity',
      'background_blur',
      'decoration',
    ]);
  });

  it('keeps every other general control in Advanced without overlap', () => {
    expect(CTA_SECTION_ADVANCED_FIELDS).toEqual([
      'split_position',
      'text_alignment',
      'text_color',
      'content_width',
      'padding_vertical',
      'border_radius',
      'animate',
      'animation_style',
      'custom_animation_css',
      'custom_class',
    ]);
    expect(
      CTA_SECTION_ADVANCED_FIELDS.filter((field) =>
        CTA_SECTION_BASIC_FIELDS.includes(field)
      )
    ).toEqual([]);
    expect(new Set(CTA_SECTION_ADVANCED_FIELDS).size).toBe(
      CTA_SECTION_ADVANCED_FIELDS.length
    );
  });

  it('exposes media position and text alignment while editing an image', () => {
    expect(CTA_SECTION_IMAGE_FIELDS).toEqual([
      'split_image',
      'split_image_alt',
      'image_presentation',
      'split_position',
      'text_alignment',
      'split_image_size',
      'image_scale',
      'image_focus_x',
      'image_focus_y',
    ]);
  });
});

describe('shared section animation settings', () => {
  it('keeps Hero effects and custom settings in Advanced', () => {
    expect(HERO_ADVANCED_FIELDS).toEqual([
      'parallax',
      'animate',
      'animation_style',
      'custom_animation_css',
      'custom_class',
    ]);
    expect(
      HERO_ADVANCED_FIELDS.filter((field) => HERO_BASIC_FIELDS.includes(field))
    ).toEqual([]);
  });

  it('keeps Content Grid presets in Basics and custom CSS in Advanced', () => {
    expect(CONTENT_GRID_LAYOUT_FIELDS).toEqual(
      expect.arrayContaining(['animate', 'animation_style'])
    );
    expect(CONTENT_GRID_ADVANCED_FIELDS).toContain('custom_animation_css');
  });
});
