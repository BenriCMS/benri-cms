import { describe, expect, it } from 'vitest';
import hero from '../../../plugins/hero/plugin.json';
import comparison from '../../../plugins/data-table/plugin.json';
import landing from '../../../themes/default/templates/landing.json';
import { getDefaultsFromSchema } from '../components/editor/pageEditor/schemaUtils';
import {
  localizeSampleData,
  localizeSampleSchema,
  translateSampleText,
} from './sampleContent';

describe('localized built-in samples', () => {
  it('creates Polish hero copy while retaining technical defaults and source schema', () => {
    const defaults = getDefaultsFromSchema(hero.schema, 'pl');
    expect(defaults.title).toBe('Wprowadź swój kolejny wielki pomysł w życie');
    expect(defaults.primary_button_text).toBe('Zacznij teraz');
    expect(defaults.primary_button_style).toBe(
      hero.schema.properties.primary_button_style.default
    );
    expect(defaults.primary_button_url).toBeUndefined();
    expect(hero.schema.properties.title.default).toBe(
      'Bring your next big idea to life'
    );
    expect(getDefaultsFromSchema(hero.schema, 'en').title).toBe(
      hero.schema.properties.title.default
    );
  });

  it('localizes nested comparison and template samples without changing IDs or links', () => {
    const defaults = getDefaultsFromSchema(comparison.schema, 'pl');
    expect(defaults.title).toBe('Porównaj dostępne opcje');
    const template = localizeSampleData(landing, 'pl');
    expect(template.name).toBe('Strona główna CMS');
    const navigation = template.layout.root.children[0] as any;
    const original = landing.layout.root.children[0] as any;
    expect(navigation.id).toBe(original.id);
    expect(navigation.plugin).toBe('nav-bar');
    expect(navigation.data.menu_items[0]).toEqual({
      label: 'Funkcje',
      url: '#features',
    });
    expect(navigation.data.logo_text).toBe('BenriCMS');
    expect(original.data.menu_items[0].label).toBe('Features');
  });

  it('preserves schema enums including text-named fields within object and array defaults', () => {
    const schema = {
      properties: {
        label: { type: 'string', enum: ['Button'], default: 'Button' },
        cards: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              label: { type: 'string', enum: ['Button'] },
              title: { type: 'string' },
            },
          },
          default: [{ label: 'Button', title: 'Card Title' }],
        },
      },
    };
    const result = localizeSampleSchema(schema, 'pl');
    expect(result.properties.label).toEqual(schema.properties.label);
    expect(result.properties.cards.default).toEqual([
      { label: 'Button', title: 'Tytuł karty' },
    ]);
    expect(schema.properties.cards.default[0].title).toBe('Card Title');
  });

  it('protects code, styles, keys and unknown text, and keeps independent clones', () => {
    const seed = {
      title: 'Custom sample',
      text: 'Read more',
      url: 'Read more',
      code: 'Read more',
      style: { content: 'Read more' },
      type: 'Read more',
      id: 'Read more',
    };
    const copy = localizeSampleData(seed, 'pl');
    expect(copy).toEqual({ ...seed, text: 'Czytaj dalej' });
    copy.style.content = 'edited';
    expect(seed.style.content).toBe('Read more');
    expect(localizeSampleData(seed, 'en')).toEqual(seed);
    expect(translateSampleText('constructor', 'pl')).toBe('constructor');
  });
});
