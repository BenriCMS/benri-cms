import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import DynamicForm from './DynamicForm';

const locale = vi.hoisted(() => ({ language: 'pl' }));
vi.mock('../../contexts/AdminPreferencesContext', () => ({
  useAdminPreferences: () => ({ preferences: { language: locale.language } }),
}));
vi.mock('../../contexts/ThemeContext', () => ({
  useTheme: () => ({ themeColors: {} }),
}));
vi.mock('./RichTextEditor', () => ({ default: () => null }));

const schema = {
  type: 'object',
  properties: {
    title: { type: 'string', default: 'Heading' },
    label: { type: 'string', enum: ['Button', 'Text'], default: 'Button' },
  },
};

function renderForm(data: Record<string, unknown> = {}) {
  return renderToStaticMarkup(
    <DynamicForm schema={schema} uiConfig={{ order: ['title', 'label'] }} data={data} onChange={() => {}} />
  );
}

describe('form sample defaults', () => {
  beforeEach(() => { locale.language = 'pl'; });

  it('initializes new Polish text while retaining the raw selected enum value', () => {
    const html = renderForm();
    expect(html).toContain('value="Nagłówek"');
    expect(html).toContain('visual-select-option--selected" title="Przycisk"');
    expect(html).not.toContain('value="Przycisk"');
    expect(schema.properties.title.default).toBe('Heading');
  });

  it('keeps explicitly supplied content even when it equals the English sample', () => {
    const html = renderForm({ title: 'Heading', label: 'Text' });
    expect(html).toContain('value="Heading"');
    expect(html).toContain('visual-select-option--selected" title="Tekst"');
    expect(html).not.toContain('value="Nagłówek"');
  });

  it('keeps English starter text when English is selected', () => {
    locale.language = 'en';
    expect(renderForm()).toContain('value="Heading"');
  });
});
