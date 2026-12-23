import { describe, expect, it } from 'vitest';
import {
  applyGridCardTemplate,
  pickCardStyleFields,
  getCardTexts,
  getDefaultCardElementOrder,
  updateCardText,
} from './cardUtils';
import { GRID_SHARED_CARD_FIELDS } from './fieldSets';

describe('Card description persistence', () => {
  it.each([undefined, []])('saves an inline legacy description with texts=%j', (texts) => {
    const original = { title: 'Card', description: 'Original', texts };
    const updated = updateCardText(original, 0, 'Edited description');
    const reloaded = JSON.parse(JSON.stringify(updated));
    expect(getCardTexts(reloaded)).toEqual([{ text: 'Edited description' }]);
    expect(getDefaultCardElementOrder(reloaded)).toContain('text:0');
    expect(reloaded.description).toBe('');
    expect(original.description).toBe('Original');
    expect(original.texts).toEqual(texts);
  });

  it('preserves other descriptions and the edited text styling', () => {
    const data = {
      description: 'Legacy',
      texts: [{ text: 'First', text_color: '#123456' }, { text: 'Second' }],
    };
    expect(updateCardText(data, 0, 'Updated').texts).toEqual([
      { text: 'Updated', text_color: '#123456' }, { text: 'Second' },
    ]);
    expect(data.texts[0].text).toBe('First');
  });

  it('allows clearing a description without restoring its legacy value', () => {
    expect(getCardTexts(updateCardText({ description: 'Original', texts: [] }, 0, '')))
      .toEqual([{ text: '' }]);
  });
});

describe('shared grid card icon design', () => {
  it('shares icon styling without replacing each card icon', () => {
    const result = applyGridCardTemplate(
      {
        icon: '<svg>template</svg>',
        icon_type: 'svg',
        icon_size: 48,
        icon_color: '#FF0000',
        icon_background: true,
      },
      {
        icon: '<svg>individual</svg>',
        icon_type: 'svg',
        icon_size: 20,
        icon_color: '#000000',
      },
      GRID_SHARED_CARD_FIELDS
    );

    expect(result.icon).toBe('<svg>individual</svg>');
    expect(result.icon_type).toBe('svg');
    expect(result.icon_size).toBe(48);
    expect(result.icon_color).toBe('#FF0000');
    expect(result.icon_background).toBe(true);
  });
});

it('shares only relevant dark choices and preserves independent card metadata and content', () => {
  const data = { background_color: '#ffffff', _dark_colors: { background_color: '#123456', title_color: '#abcdef', private_color: '#111111' } };
  expect(pickCardStyleFields(data, ['background_color'])).toEqual({ background_color: '#ffffff', _dark_colors: { background_color: '#123456' } });
  const updated = applyGridCardTemplate(data, { title: 'Authored', _dark_colors: { private_color: '#222222' } }, ['background_color', 'title_color']);
  expect(updated).toMatchObject({ title: 'Authored', _dark_colors: { background_color: '#123456', title_color: '#abcdef', private_color: '#222222' } });
});


it('realigns a shared light field with omitted dark behavior while retaining unrelated card choices', () => {
  const grid = { title_color: '#123456' };
  const card = { title: 'Authored card', _dark_colors: { title_color: '#abcdef', private_color: '#222222' } };
  const updated = applyGridCardTemplate(grid, card, ['title_color']);
  expect(updated).toMatchObject({ title: 'Authored card', title_color: '#123456', _dark_colors: { private_color: '#222222' } });
  expect(updated._dark_colors).not.toHaveProperty('title_color');
  expect(card._dark_colors.title_color).toBe('#abcdef');
  const shared = applyGridCardTemplate({ ...grid, _dark_colors: { title_color: '#fedcba' } }, card, ['title_color']);
  expect(shared._dark_colors).toEqual({ private_color: '#222222', title_color: '#fedcba' });
  expect(applyGridCardTemplate(grid, { _dark_colors: { title_color: '#abcdef' } }, ['title_color'])).not.toHaveProperty('_dark_colors');
});


it.each([{ text_color: '#abcdef' }, { _dark_colors: { text_color: '#123456' } }])('shares text styling %j without replacing sibling legacy paragraphs', (style) => {
  const grid = { texts: [{ text: 'First paragraph', ...style }] };
  const cards = ['First paragraph', 'Second paragraph'].map(description => ({ description, texts: [] }));
  const saved = JSON.parse(JSON.stringify(cards.map(card => applyGridCardTemplate(grid, card, ['texts']))));
  expect(saved.map((card: any) => card.texts)).toEqual([
    [{ text: 'First paragraph', ...style }],
    [{ text: 'Second paragraph', ...style }],
  ]);
  expect(saved.map((card: any) => card.description)).toEqual(['First paragraph', 'Second paragraph']);
  expect(cards.every(card => card.texts.length === 0)).toBe(true);
});
