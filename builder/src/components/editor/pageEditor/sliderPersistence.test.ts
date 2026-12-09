import { describe, expect, it } from 'vitest';
import type { LayoutNode, PageLayout } from '../../../api/client';
import { migrateSliderNodes, SLIDER_DATA_VERSION } from './layoutTree';

describe('Slider persistence', () => {
  it('preserves every Slider setting and child order through save/reload JSON', () => {
    const settings = {
      _slider_data_version: SLIDER_DATA_VERSION,
      preset: 'filmstrip', height: 640, slides_visible: 6,
      padding_horizontal: '2xl', padding_top: 'xs', padding_bottom: 'lg',
      show_arrows: false, arrow_style: 'plain', arrow_icon: 'chevron',
      arrow_icon_size: 32, arrow_thickness: 3.5, arrow_position: 'beside', show_dots: true, autoplay: true,
      autoplay_interval: 13, loop: false, pause_on_hover: false,
      gap: 'sm', border_radius: 47, seamless: true,
      custom_class: 'campaign featured',
      animation_css: 'transition: transform 300ms ease',
    };
    const slider: LayoutNode = {
      type: 'block', id: 'slider', plugin: 'slider', data: settings,
      children: [
        { type: 'block', id: 'image', plugin: 'image-block', data: { alt: 'Meaningful' } },
        { type: 'block', id: 'card', plugin: 'card', data: { title: 'Card' } },
      ],
    };
    const layout: PageLayout = {
      root: {
        type: 'container', id: 'root', style: {},
        flex: { display: 'flex', flexDirection: 'column', flexWrap: 'nowrap', justifyContent: 'flex-start', alignItems: 'stretch', gap: '0' },
        children: [slider],
      },
    };

    const reloaded = JSON.parse(JSON.stringify(layout)) as PageLayout;
    const migrated = migrateSliderNodes(reloaded.root!);
    const savedSlider = migrated.children?.[0];
    expect(savedSlider?.type).toBe('block');
    if (savedSlider?.type !== 'block') throw new Error('Slider was not persisted');
    expect(savedSlider.data).toEqual(settings);
    expect(savedSlider.children?.map((node) => node.id)).toEqual(['image', 'card']);
  });
});
