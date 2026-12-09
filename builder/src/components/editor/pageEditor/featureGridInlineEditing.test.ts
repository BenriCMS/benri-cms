import { describe, expect, it } from 'vitest';
import { updateFeatureGridText } from './featureGridInlineEditing';

describe('Feature Grid inline text updates', () => {
  const data = {
    section_title: 'Features',
    section_description: 'Intro',
    columns: '2',
    element_order: ['feature:1', 'title', 'feature:0'],
    features: [
      { title: 'First', description: 'First description', image: '/one.png' },
      { title: 'Second', description: 'Second description', link_text: 'Read more', link_url: '/details', title_color: '#abcdef' },
    ],
  };

  it('updates the rendered card index without changing other fields or card order', () => {
    const updated = updateFeatureGridText(data, { type: 'feature', index: 1, element: 'title' }, 'Drugi');
    expect(updated).toEqual({ ...data, features: [data.features[0], { ...data.features[1], title: 'Drugi' }] });
    expect(data.features[1].title).toBe('Second');
    expect(updated.features[0]).toBe(data.features[0]);
  });

  it('writes link labels independently of destinations and supports empty text', () => {
    const updated = updateFeatureGridText(data, { type: 'feature', index: 1, element: 'link' }, 'Więcej');
    expect(updated.features[1]).toEqual({ ...data.features[1], link_text: 'Więcej' });
    expect(updateFeatureGridText(data, { type: 'feature', index: 0, element: 'description' }, '').features[0].description).toBe('');
  });

  it('preserves latest sidebar edits when committing section text', () => {
    const latest = { ...data, columns: '4', card_padding: 'lg' };
    expect(updateFeatureGridText(latest, { type: 'title' }, 'Nowy tytuł')).toEqual({ ...latest, section_title: 'Nowy tytuł' });
    expect(updateFeatureGridText(latest, { type: 'description' }, 'New intro').section_description).toBe('New intro');
    expect(updateFeatureGridText(latest, { type: 'subtitle' }, 'Eyebrow').section_subtitle).toBe('Eyebrow');
  });

  it('ignores a card removed during editing and non-text targets', () => {
    expect(updateFeatureGridText(data, { type: 'feature', index: 9, element: 'title' }, 'Lost')).toBe(data);
    expect(updateFeatureGridText(data, { type: 'feature', index: 0, element: 'image' }, 'Wrong')).toBe(data);
    expect(updateFeatureGridText(data, { type: 'general' }, 'Wrong')).toBe(data);
  });
});
