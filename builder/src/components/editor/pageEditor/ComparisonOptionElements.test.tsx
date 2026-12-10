import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import ComparisonOptionElements from './editors/ComparisonOptionElements';
import { normalizeComparison } from './dataTableUtils';

const language = vi.hoisted(() => ({ value: 'en' as 'en' | 'pl' }));
vi.mock('../../../i18n', async (importOriginal) => {
  const original = await importOriginal<any>();
  return { ...original, useI18n: () => ({ language: language.value, text: (message: string, params = {}) => original.translateText(message, language.value, params) }) };
});
const tree = vi.hoisted(() => ({ props: null as any }));
vi.mock('./PluginElementTree', async (importOriginal) => {
  const original = await importOriginal<any>();
  return { default: (props: any) => { tree.props = props; return <original.default {...props} />; } };
});
const plan = normalizeComparison([{
  name: 'Self-hosted', primary_value: 'Free forever', highlighted: true,
  highlight_label: 'Alpha available', cta_label: 'Start', cta_url: '/start',
  bullet_list: 'All features\nOwn server', note: 'Server costs apply.',
  heading_elements: ['name', 'badge', 'value', 'list', 'cta', 'note'],
}], []).plans[0];

beforeEach(() => { tree.props = null; language.value = 'en'; });
describe('comparison option element list', () => {
  it('uses the shared drag rows for the badge, headings and button without an accordion', () => {
    const html = renderToStaticMarkup(<ComparisonOptionElements plan={plan} onChange={() => {}} onEdit={() => {}} />);
    expect(html).not.toContain('<details');
    expect(html.match(/class="editor-element-row-drag"/g)).toHaveLength(6);
    expect(tree.props.order).toEqual(plan.heading_elements);
    expect([...tree.props.items.values()].map((item: any) => item.label)).toEqual([
      'Option name', 'Highlight badge', 'Main value', 'Bullet list', 'Button', 'Option note',
    ]);
  });

  for (const [from, to, expected] of [
    ['badge', 'name', ['badge', 'name', 'value', 'list', 'cta', 'note']],
    ['value', 'badge', ['name', 'value', 'badge', 'list', 'cta', 'note']],
    ['cta', 'badge', ['name', 'cta', 'badge', 'value', 'list', 'note']],
  ] as const) {
    it(`persists the ${from} drag order while retaining every content field`, () => {
      const onChange = vi.fn();
      renderToStaticMarkup(<ComparisonOptionElements plan={plan} onChange={onChange} onEdit={() => {}} />);
      tree.props.onMove(from, to);
      expect(onChange).toHaveBeenCalledWith({ ...plan, heading_elements: expected });
      expect(plan.heading_elements).toEqual(['name', 'badge', 'value', 'list', 'cta', 'note']);
    });
  }

  it('opens the actual element editor and removes only the chosen element', () => {
    const onEdit = vi.fn(), onChange = vi.fn();
    renderToStaticMarkup(<ComparisonOptionElements plan={plan} onChange={onChange} onEdit={onEdit} />);
    tree.props.items.get('badge').onEdit();
    expect(onEdit).toHaveBeenCalledWith('option_badge');
    tree.props.items.get('cta').onDelete();
    expect(onChange).toHaveBeenCalledWith({ ...plan, heading_elements: ['name', 'badge', 'value', 'list', 'note'] });
  });

  it('localizes the element list while preserving authored content', () => {
    language.value = 'pl';
    const html = renderToStaticMarkup(<ComparisonOptionElements plan={plan} onChange={() => {}} onEdit={() => {}} />);
    expect(html).toContain('Wyróżniająca etykieta');
    expect(html).toContain('Główna wartość');
    expect(html).toContain('Self-hosted');
    expect(html).toContain('Alpha available');
  });
});
