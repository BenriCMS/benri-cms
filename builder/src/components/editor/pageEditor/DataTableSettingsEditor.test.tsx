import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Plugin } from '../../../api/client';
import type { ComparisonOptionTextField } from './dataTableUtils';
import definition from '../../../../../plugins/data-table/plugin.json';
import DataTableSettingsEditor from './editors/DataTableSettingsEditor';

vi.mock('../../../i18n', () => ({ useI18n: () => ({ language: 'en', text: (message: string) => message }) }));
const forms = vi.hoisted(() => ({ props: [] as any[] }));
vi.mock('../../form/DynamicForm', () => ({ default: (props: any) => {
  forms.props.push(props);
  return <div data-form-fields={Object.keys(props.schema.properties).join(',')} />;
} }));
const data = {
  title: 'Build with us', features: [], plans: [
    { name: 'Self-hosted', primary_value: 'Free forever', highlighted: true,
      highlight_label: 'Alpha available', cta_label: 'Start', cta_url: '/start',
      heading_elements: ['name', 'badge', 'value', 'cta'] },
    { name: 'Contribute', heading_elements: ['name'] },
  ],
};
const render = (index: number | null, field: ComparisonOptionTextField | null = null) => renderToStaticMarkup(
  <DataTableSettingsEditor plugin={definition as unknown as Plugin} data={data}
    selectedOptionIndex={index} selectedOptionTextField={field} selectedOptionRevision={0}
    onOptionSelect={() => {}} onChange={() => {}} onDelete={() => {}} />
);

const tab = (html: string, label: string) => {
  const match = html.match(new RegExp(`<[^>]+data-slot="tabs-trigger"[^>]*>${label}<`));
  expect(match).not.toBeNull();
  return match![0];
};

beforeEach(() => { forms.props = []; });
describe('comparison sidebar navigation', () => {
  it('starts on General with shared tabs and section/layout settings, without the old menu', () => {
    const html = render(null);
    expect(html.match(/role="tablist"/g)).toHaveLength(1);
    expect(tab(html, 'General')).toContain('aria-selected="true"');
    expect(tab(html, 'Elements')).toContain('role="tab"');
    expect(html).toContain('Build with us');
    expect(html).toContain('data-slot="input"');
    expect(html).toContain('data-slot="textarea"');
    expect(html).toContain('data-slot="tabs-content"');
    expect(html).not.toContain('data-table-settings-editor__sections');
    expect(forms.props.some(form => form.schema.properties.desktop_layout)).toBe(true);
  });

  it('opens a selected card directly on General without a redundant badge settings form', () => {
    const html = render(0);
    expect(html).toContain('Self-hosted');
    expect(html).toContain('Highlight this option');
    expect(tab(html, 'Elements')).toContain('role="tab"');
    expect(forms.props.some(form => form.schema.properties.highlight_variant)).toBe(false);
  });

  for (const field of ['option_badge', 'option_name', 'option_value', 'option_cta'] as const) {
    it(`keeps General and Elements accessible when editing ${field}`, () => {
      const html = render(0, field);
      expect(html.match(/role="tablist"/g)).toHaveLength(1);
      expect(tab(html, 'General')).toContain('role="tab"');
      expect(tab(html, 'Elements')).toContain('aria-selected="true"');
      expect(html).toContain('Move earlier');
      expect(html).toContain('data-slot="native-select"');
      expect(html).toContain('data-slot="button"');
      expect(html).toContain('Move later');
      expect(html).toContain('>Self-hosted</button>');
      if (field === 'option_badge') expect(forms.props.some(form => form.schema.properties.highlight_variant)).toBe(true);
    });
  }
});
