import { describe, expect, it } from 'vitest';

import {
  getDefaultsFromSchema,
  limitArrayItemFields,
  pickSchemaFields,
  pickUiFields,
} from './schemaUtils';

describe('schemaUtils', () => {
  it('picks schema fields and keeps only relevant required entries', () => {
    const schema = {
      type: 'object',
      properties: {
        title: { type: 'string' },
        body: { type: 'string' },
      },
      required: ['title', 'body'],
    };

    expect(pickSchemaFields(schema, ['body'])).toEqual({
      type: 'object',
      properties: { body: { type: 'string' } },
      required: ['body'],
    });
    expect(schema.properties).toHaveProperty('title');
  });

  it('picks UI fields in the requested order without retaining groups', () => {
    const uiConfig = {
      order: ['title', 'body'],
      groups: { content: ['title', 'body'] },
      fields: { title: { widget: 'text' }, body: { widget: 'rich-text' } },
    };

    expect(pickUiFields(uiConfig, ['body'])).toEqual({
      order: ['body'],
      groups: {},
      fields: { body: { widget: 'rich-text' } },
    });
  });

  it('limits nested array fields without mutating the source definitions', () => {
    const schema = {
      properties: {
        cards: {
          items: {
            properties: {
              title: { type: 'string' },
              internalId: { type: 'string' },
            },
          },
        },
      },
    };
    const uiConfig = {
      fields: {
        cards: {
          fields: { title: { widget: 'text' }, internalId: { hidden: true } },
        },
      },
    };

    const result = limitArrayItemFields(schema, uiConfig, {
      cards: ['title'],
    });

    expect(result.schema.properties.cards.items.properties).toEqual({
      title: { type: 'string' },
    });
    expect(result.uiConfig.fields.cards.fields).toEqual({
      title: { widget: 'text' },
    });
    expect(schema.properties.cards.items.properties).toHaveProperty(
      'internalId'
    );
  });

  it('derives independent defaults for explicit, boolean, and array fields', () => {
    const schema = {
      properties: {
        settings: { default: { color: 'blue' } },
        published: { type: 'boolean' },
        tags: { type: 'array' },
        title: { type: 'string' },
      },
    };

    const defaults = getDefaultsFromSchema(schema);
    expect(defaults).toEqual({
      settings: { color: 'blue' },
      published: false,
      tags: [],
    });

    defaults.settings.color = 'red';
    expect(schema.properties.settings.default.color).toBe('blue');
  });
  it('localizes only new sample defaults and keeps existing same-string content and enums', () => {
    const schema = { properties: {
      title: { type: 'string', default: 'Heading' },
      label: { type: 'string', enum: ['Button'], default: 'Button' },
      style: { type: 'string', default: 'solid' },
      url: { type: 'string', default: '/about' },
      cards: { type: 'array', default: [{ text: 'Button' }] },
    } };
    const defaults = getDefaultsFromSchema(schema, 'pl');
    expect(defaults).toEqual({ title: 'Nagłówek', label: 'Button', style: 'solid', url: '/about', cards: [{ text: 'Przycisk' }] });
    const savedData = { title: 'Heading', cards: [{ text: 'Button' }] };
    const merged = { ...defaults, ...savedData };
    expect(merged.title).toBe('Heading');
    expect(merged.cards).toBe(savedData.cards);
    expect(getDefaultsFromSchema(schema, 'en').title).toBe('Heading');
    defaults.cards[0].text = 'Changed';
    expect(schema.properties.cards.default[0].text).toBe('Button');
  });

});
