import plugin from '../../../../../plugins/nav-bar/plugin.json';
import { expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import NavbarSettingsEditor from './editors/NavbarSettingsEditor';

const controls = vi.hoisted(() => ({ form: null as any }));
vi.mock('../../../i18n', () => ({ useI18n: () => ({ language: 'en', text: (value: string) => value }) }));
vi.mock('../../form/DynamicForm', () => ({ default: (props: any) => { controls.form = props; return <div />; } }));


it('offers shared menu colors without Advanced and preserves menu content when editing them', () => {
  const onChange = vi.fn();
  const menu_items = [{ label: 'About', url: '/about', target: '_blank' }];
  renderToStaticMarkup(<NavbarSettingsEditor plugin={plugin}
    data={{ menu_items, menu_item_color: '#123456' }}
    target={{ type: 'general' }} onTargetChange={() => {}} onChange={onChange}
    onSave={() => {}} saving={false} hiddenOnPage={false} onHiddenOnPageChange={() => {}}
  />);
  for (const field of ['menu_item_color', 'menu_item_hover_color', 'menu_item_active_color']) {
    expect(controls.form.schema.properties).toHaveProperty(field);
    expect(controls.form.uiConfig.fields[field].type).toBe('color');
    controls.form.onChange({}, { [field]: '#abcdef' });
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ [field]: '#abcdef', menu_items }));
  }
});
