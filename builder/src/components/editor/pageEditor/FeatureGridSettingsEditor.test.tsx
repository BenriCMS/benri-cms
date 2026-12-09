import pluginDefinition from '../../../../../plugins/feature-grid/plugin.json';
import type { Plugin } from '../../../api/client';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import FeatureGridSettingsEditor from './editors/FeatureGridSettingsEditor';

vi.mock('../../../i18n', () => ({ useI18n: () => ({ language: 'en', text: (message: string) => message }) }));
vi.mock('../../../contexts/ThemeContext', () => ({ useTheme: () => ({ themeColors: {} }) }));
vi.mock('../../form/RichTextEditor', () => ({ default: () => null }));

const plugin = pluginDefinition as unknown as Plugin;

describe('Feature Grid card content controls', () => {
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
