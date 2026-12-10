import pluginDefinition from '../../../../../plugins/feature-grid/plugin.json';
import type { Plugin } from '../../../api/client';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import FeatureGridSettingsEditor from './editors/FeatureGridSettingsEditor';

vi.mock('../../../i18n', () => ({ useI18n: () => ({ language: 'en', text: (message: string) => message }) }));
vi.mock('../../../contexts/ThemeContext', () => ({ useTheme: () => ({ themeColors: {} }) }));
vi.mock('../../form/RichTextEditor', () => ({ default: () => null }));

const form = vi.hoisted(() => ({ props: null as any, capture: false }));
vi.mock('../../form/DynamicForm', async (importOriginal) => {
  const original = await importOriginal<any>();
  return { default: (props: any) => {
    form.props = props;
    return form.capture ? null : <original.default {...props} />;
  } };
});

const plugin = pluginDefinition as unknown as Plugin;

describe('Feature Grid card content controls', () => {
  it('keeps canvas text when a mounted sidebar emits stale text alongside a color edit', () => {
    form.capture = true;
    try {
      let data = { features: [{ title: 'First', title_color: '#111111', description: 'Description' }] };
      const renderCurrent = () => renderToStaticMarkup(<FeatureGridSettingsEditor
        plugin={plugin} data={data} target={{ type: 'feature', index: 0, element: 'title' }}
        onTargetChange={() => {}} onDelete={() => {}} onChange={(next) => { data = next as typeof data; }} />);
      renderCurrent();
      const staleFormData = form.props.data;
      data = { features: [{ ...data.features[0], title: 'Second' }] };
      renderCurrent();
      form.props.onChange({ ...staleFormData, title_color: '#123456' }, { title_color: '#123456' });
      expect(data.features[0]).toMatchObject({ title: 'Second', title_color: '#123456', description: 'Description' });
    } finally { form.capture = false; }
  });
  for (const [element, value] of [
    ['title', 'Editable card heading'],
    ['description', 'Editable card description'],
    ['link', 'Editable link label'],
  ] as const) {
    it(`exposes the actual ${element} text alongside styling controls`, () => {
      const html = renderToStaticMarkup(<FeatureGridSettingsEditor
        plugin={plugin}
        data={{ features: [{ title: 'Editable card heading', description: 'Editable card description', link_text: 'Editable link label', link_url: '/details' }] }}
        target={{ type: 'feature', index: 0, element }}
        onTargetChange={() => {}} onChange={() => {}} onDelete={() => {}}
      />);
      expect(html).toContain(value);
      if (element === 'link') expect(html).toContain('/details');
    });
  }
});
