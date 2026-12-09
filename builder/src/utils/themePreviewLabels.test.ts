import { describe, expect, it } from 'vitest';
import { translateText } from '../i18n';
import { themePreviewLabels } from './themePreviewLabels';

const bundled = {
  id: 'default',
  name: 'Light',
  description: 'A default theme. Copy it, alter it, make it your own.',
};

describe('theme preview metadata', () => {
  it('switches bundled metadata between Polish and English', () => {
    const polish = themePreviewLabels(bundled, (value) => translateText(value, 'pl'));
    expect(polish).toEqual({
      name: 'Jasny',
      description: 'Domyślny motyw. Skopiuj go i dostosuj do własnych potrzeb.',
    });
    expect(themePreviewLabels(bundled, (value) => translateText(value, 'en'))).toEqual({
      name: bundled.name,
      description: bundled.description,
    });
    expect(themePreviewLabels({ id: 'dark-theme', name: 'Dark', description: 'A dark variant of the default theme' }, (value) => translateText(value, 'pl'))).toEqual({
      name: 'Ciemny',
      description: 'Ciemny wariant domyślnego motywu',
    });
  });

  it('preserves custom themes even when their text matches bundled English', () => {
    const custom = { ...bundled, id: 'custom' };
    expect(themePreviewLabels(custom, (value) => translateText(value, 'pl'))).toEqual({ name: custom.name, description: custom.description });
    expect(themePreviewLabels({ ...custom, id: 'constructor' }, (value) => translateText(value, 'pl'))).toEqual({ name: custom.name, description: custom.description });
  });

  it('preserves edited built-in text and leaves the source untouched', () => {
    const edited = { ...bundled, name: 'Dark', description: 'Our custom theme' };
    expect(themePreviewLabels(edited, (value) => translateText(value, 'pl'))).toEqual({ name: 'Dark', description: 'Our custom theme' });
    expect(edited.name).toBe('Dark');
    expect(bundled.name).toBe('Light');
  });
});
